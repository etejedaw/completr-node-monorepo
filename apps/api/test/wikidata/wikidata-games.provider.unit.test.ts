import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sendLongQueriesAsPost } from "../../src/wikidata/utils/send-long-queries-as-post.util";
import {
	MAX_GET_URL_LENGTH,
	WIKIDATA_HTTP_OPTIONS
} from "../../src/wikidata/wikidata.constants";
import { WikidataClient } from "../../src/wikidata/wikidata.provider";
import {
	assertServiceError,
	buildClient,
	createFakeClock,
	fetchThatHangsUntilAborted,
	htmlResponse,
	scriptedFetch
} from "../scraping/scraping-fakes";
import { captureRejection } from "../unit-helpers/mocks";

const DIRECT = "http://www.wikidata.org/prop/direct/";
const LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const HADES = "http://www.wikidata.org/entity/Q1";

function row(item: string, property: string, value: string) {
	return {
		item: { type: "uri", value: item },
		property: { type: "uri", value: property },
		value: { type: "literal", value }
	};
}

function sparqlResponse(bindings: unknown[]) {
	return new Response(JSON.stringify({ results: { bindings } }));
}

function clientRespondingWith(...responses: (Response | Error)[]) {
	const clock = createFakeClock();
	const scripted = scriptedFetch(clock, responses);
	return {
		client: new WikidataClient(
			buildClient(
				clock,
				sendLongQueriesAsPost(scripted.fetch),
				WIKIDATA_HTTP_OPTIONS
			)
		),
		calls: scripted.calls
	};
}

function sentQuery(call: { url: string; init: RequestInit }) {
	const params =
		call.init.body instanceof URLSearchParams
			? call.init.body
			: new URL(call.url).searchParams;
	return params.get("query") ?? "";
}

void describe("WikidataClient batch lookups, request", () => {
	void it("asks for every distinct slug in one GET", async () => {
		const { client, calls } = clientRespondingWith(sparqlResponse([]));

		await client.findGamesByRawgSlugs(["hades", " celeste ", "", "hades"]);

		assert.equal(calls.length, 1);
		assert.equal(calls[0]!.init.method, undefined);
		const query = sentQuery(calls[0]!);
		assert.match(query, /VALUES \?match \{ "hades" "celeste" \}/);
		assert.match(query, /\?item wdt:P9968 \?match \./);
		for (const property of ["P2816", "P2864", "P1733", "P12054", "P577"])
			assert.match(query, new RegExp(`wdt:${property}\\b`));
	});

	void it("asks for titles in English and in the default language, only for items with some id", async () => {
		const { client, calls } = clientRespondingWith(sparqlResponse([]));

		await client.findGamesByTitles(['Say "Hi"\\', "Hades"]);

		const query = sentQuery(calls[0]!);
		assert.ok(
			query.includes(
				String.raw`{ "Say \"Hi\"\\"@en "Say \"Hi\"\\"@mul "Hades"@en "Hades"@mul }`
			)
		);
		assert.match(query, /FILTER EXISTS/);
	});

	void it("does not call Wikidata without usable slugs or titles", async () => {
		const { client, calls } = clientRespondingWith();

		assert.deepEqual(await client.findGamesByRawgSlugs([]), []);
		assert.deepEqual(await client.findGamesByTitles([" ", ""]), []);
		assert.equal(calls.length, 0);
	});

	void it("sends a query too long for a URL as POST with the same headers and throttle", async () => {
		const { client, calls } = clientRespondingWith(
			sparqlResponse([]),
			sparqlResponse([])
		);
		const slugs = Array.from(
			{ length: 200 },
			(_, index) => `some-quite-long-game-slug-${index}`
		);

		await client.findGamesByRawgSlugs(slugs);
		await client.findGamesByRawgSlugs(slugs);

		const [first, second] = calls;
		assert.equal(first!.url, "https://query.wikidata.org/sparql");
		assert.equal(first!.init.method, "POST");
		assert.ok(
			sentQuery(first!).includes('"some-quite-long-game-slug-199"')
		);
		const headers = first!.init.headers as Record<string, string>;
		assert.equal(headers.Accept, "application/sparql-results+json");
		assert.equal(
			headers["User-Agent"],
			"CompletrBot/1.0 (+https://www.completr.app)"
		);
		assert.ok(
			second!.at - first!.at >= WIKIDATA_HTTP_OPTIONS.minDelayMs,
			"the throttle also applies to POST"
		);
	});

	void it("keeps GET up to the length limit and switches right after it", async () => {
		const { fetch, calls } = scriptedFetch(createFakeClock(), [
			sparqlResponse([]),
			sparqlResponse([])
		]);
		const base = "https://query.wikidata.org/sparql?query=";
		const atLimit = base.padEnd(MAX_GET_URL_LENGTH, "a");

		await sendLongQueriesAsPost(fetch)(atLimit, {});
		await sendLongQueriesAsPost(fetch)(`${atLimit}a`, {});

		assert.deepEqual(
			calls.map(({ init }) => init.method),
			[undefined, "POST"]
		);
	});
});

void describe("WikidataClient batch lookups, response", () => {
	void it("groups the rows of an item and keeps the earliest year", async () => {
		const { client } = clientRespondingWith(
			sparqlResponse([
				row(HADES, `${DIRECT}P9968`, "hades"),
				row(HADES, LABEL, "Hades"),
				row(HADES, LABEL, "Hades"),
				row(HADES, `${DIRECT}P2816`, "62941"),
				row(HADES, `${DIRECT}P2864`, "10037"),
				row(HADES, `${DIRECT}P1733`, "1145360"),
				row(HADES, `${DIRECT}P1733`, "99"),
				row(HADES, `${DIRECT}P12054`, "hades"),
				row(HADES, `${DIRECT}P577`, "2020-09-17T00:00:00Z"),
				row(HADES, `${DIRECT}P577`, "2018-12-06T00:00:00Z"),
				row(HADES, `${DIRECT}P577`, "unknown")
			])
		);

		assert.deepEqual(await client.findGamesByRawgSlugs(["hades"]), [
			{
				itemId: HADES,
				labels: ["Hades"],
				releaseYear: 2018,
				rawgSlugs: ["hades"],
				externalIds: {
					hltb: ["62941"],
					opencritic: ["10037"],
					steam: ["1145360", "99"],
					metacritic: ["hades"]
				}
			}
		]);
	});

	void it("ignores incomplete rows and unknown properties", async () => {
		const { client } = clientRespondingWith(
			sparqlResponse([
				null,
				"garbage",
				{ item: { value: HADES } },
				row(HADES, `${DIRECT}P2816`, "  "),
				{ ...row(HADES, `${DIRECT}P2816`, "1"), value: { value: 7 } }
			])
		);

		assert.deepEqual(await client.findGamesByTitles(["Hades"]), []);
	});

	void it("translates a garbage body, a block and a 500 into provider errors", async () => {
		const cases: [Response[], string][] = [
			[[htmlResponse("<html>oops</html>")], "WIKIDATA_PARSE_ERROR"],
			[[new Response("{}")], "WIKIDATA_PARSE_ERROR"],
			[[htmlResponse("", 403)], "WIKIDATA_BLOCKED"],
			[
				[htmlResponse("", 500), htmlResponse("", 500)],
				"WIKIDATA_REQUEST_ERROR"
			]
		];
		for (const [responses, code] of cases) {
			const { client } = clientRespondingWith(...responses);
			assertServiceError(
				await captureRejection(client.findGamesByTitles(["Hades"])),
				code,
				"Wikidata Provider"
			);
		}
	});

	void it("fails as WIKIDATA_ABORTED when the caller aborts in flight", async () => {
		const client = new WikidataClient(
			buildClient(
				createFakeClock(),
				sendLongQueriesAsPost(fetchThatHangsUntilAborted()),
				{ timeoutMs: 60_000 }
			)
		);
		const controller = new AbortController();
		const pending = client.findGamesByRawgSlugs(["hades"], {
			signal: controller.signal
		});
		await new Promise(resolve => setImmediate(resolve));
		controller.abort();

		assertServiceError(
			await captureRejection(pending),
			"WIKIDATA_ABORTED",
			"Wikidata Provider"
		);
	});
});
