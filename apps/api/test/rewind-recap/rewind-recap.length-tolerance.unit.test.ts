import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import { ServiceError } from "../../src/common/errors/service-error";
import { PinoLogger } from "../../src/common/logger/pino.logger";
import { IaProvider } from "../../src/ia/ia.provider";
import { type RewindAiRecap } from "../../src/rewind/rewind.interface";
import {
	RewindAiRecapLastResortSchema,
	RewindAiRecapSchema
} from "../../src/rewind-recap/schemas/rewind-ai-recap.schema";
import { ScriptedIaModel, type ScriptedReply } from "../ia/scripted-ia-model";
import { captureRejection } from "../unit-helpers/mocks";

const REQUEST = {
	instructions: "Write the recap.",
	content: '{"games":{"rows":[]}}',
	schemaName: "rewind_ai_recap"
};

const RECAP: RewindAiRecap = {
	headline: "Your cozy year",
	summary: "You played a lot.\n\nYou finished more.",
	insights: [
		{ kind: "genre-pattern", title: "Cozy", body: "Farming games." },
		{ kind: "long-vs-short", title: "Short", body: "Under 10 hours." },
		{ kind: "platform-habit", title: "Switch", body: "All on Switch." }
	],
	funFact: "Two games in one day.",
	nextYearChallenge: "Finish a long one."
};

const text = (length: number) => "x".repeat(length);

const withFirstInsight = (patch: Record<string, unknown>) => ({
	...RECAP,
	insights: RECAP.insights.map((insight, index) =>
		index === 0 ? { ...insight, ...patch } : insight
	)
});

const AT_THE_EDGE: [string, (length: number) => object, number][] = [
	["headline", length => ({ ...RECAP, headline: text(length) }), 115],
	[
		"summary",
		length => ({
			...RECAP,
			summary: `${text(460)}\n\n${text(length - 462)}`
		}),
		922
	],
	["summary paragraph", length => ({ ...RECAP, summary: text(length) }), 460],
	["insight title", length => withFirstInsight({ title: text(length) }), 57],
	["insight body", length => withFirstInsight({ body: text(length) }), 345],
	["funFact", length => ({ ...RECAP, funFact: text(length) }), 230],
	[
		"nextYearChallenge",
		length => ({ ...RECAP, nextYearChallenge: text(length) }),
		207
	]
];

function generate(...replies: ScriptedReply[]) {
	const model = new ScriptedIaModel(replies);
	const recap = new IaProvider(model).generateJson(
		RewindAiRecapSchema,
		REQUEST,
		RewindAiRecapLastResortSchema
	);
	return { model, recap };
}

async function assertInvalidOutput(recap: Promise<unknown>) {
	const error = await captureRejection(recap);
	assert.ok(error instanceof ServiceError);
	assert.equal(error.code, "IA_INVALID_OUTPUT");
}

afterEach(() => {
	mock.restoreAll();
});

void describe("rewind recap length tolerance", () => {
	for (const [name, build, maximum] of AT_THE_EDGE) {
		void it(`accepts ${name} at the tolerated maximum after every attempt, untrimmed`, async () => {
			const reply = build(maximum);
			const { model, recap } = generate(reply);

			assert.deepEqual(await recap, reply);
			assert.equal(model.requests.length, 3);
		});
	}

	for (const [name, build, maximum] of AT_THE_EDGE.filter(
		([name]) => name !== "summary"
	)) {
		void it(`rejects ${name} one character over the tolerance`, async () => {
			await assertInvalidOutput(generate(build(maximum + 1)).recap);
		});
	}

	void it("accepts a whole summary over its own limit only up to the tolerance", () => {
		const parse = (length: number) =>
			RewindAiRecapLastResortSchema.safeParse({
				...RECAP,
				summary: `${text(1)}${"\n".repeat(length - 2)}${text(1)}`
			}).success;

		assert.equal(parse(943), true);
		assert.equal(parse(944), false);
	});

	void it("keeps asking for a correction with the strict limits and takes the fix", async () => {
		const warn = mock.method(PinoLogger.prototype, "warn");
		const { model, recap } = generate(
			{ ...RECAP, funFact: text(205) },
			{ funFact: RECAP.funFact }
		);

		assert.deepEqual(await recap, RECAP);
		assert.equal(model.requests.length, 2);
		assert.match(model.correction(1), /maximum is 200/);
		assert.equal(warn.mock.callCount(), 0);
	});

	void it("keeps accepted fields when later replies contradict them or turn into garbage", async () => {
		const { recap } = generate(
			{ ...RECAP, headline: text(110) },
			{ headline: text(500), funFact: "replaced" },
			"<html>502</html>"
		);

		assert.deepEqual(await recap, { ...RECAP, headline: text(110) });
	});

	void it("takes each rejected field from the latest attempt that was within the tolerance", async () => {
		const { recap } = generate(
			{ ...RECAP, headline: text(112), funFact: text(400) },
			{ headline: text(300), funFact: text(220) },
			{ headline: null, funFact: text(900) }
		);

		assert.deepEqual(await recap, {
			...RECAP,
			headline: text(112),
			funFact: text(220)
		});
	});

	void it("keeps the tolerable reply when a retry times out or the provider goes down", async () => {
		const warn = mock.method(PinoLogger.prototype, "warn");
		const tolerable = { ...RECAP, headline: text(110) };
		const { model, recap } = generate(tolerable, new Error("timeout"));

		assert.deepEqual(await recap, tolerable);
		assert.equal(model.requests.length, 2);
		assert.equal(warn.mock.callCount(), 1);
	});

	void it("propagates the provider error when no reply was within the tolerance", async () => {
		const outage = new Error("provider down");

		assert.equal(await captureRejection(generate(outage).recap), outage);
		assert.equal(
			await captureRejection(
				generate({ ...RECAP, headline: text(300) }, outage).recap
			),
			outage
		);
		assert.equal(
			await captureRejection(generate("not json", outage).recap),
			outage
		);
	});

	void it("logs the tolerance without the texts", async () => {
		const warn = mock.method(PinoLogger.prototype, "warn");

		await generate({ ...RECAP, funFact: text(210) }).recap;

		assert.equal(warn.mock.callCount(), 1);
		const logged = JSON.stringify(warn.mock.calls[0]?.arguments);
		assert.match(logged, /funFact has 210 characters/);
		assert.doesNotMatch(logged, /xxxx|cozy|Farming/);
	});

	const OTHER_FAILURES: [string, ScriptedReply][] = [
		["two insights", { ...RECAP, insights: RECAP.insights.slice(1) }],
		["repeated kinds", withFirstInsight({ kind: "long-vs-short" })],
		["an extra insight field", withFirstInsight({ extra: true })],
		["an unknown kind", withFirstInsight({ kind: "nonsense" })],
		["three paragraphs", { ...RECAP, summary: "a\n\nb\n\nc" }],
		["a blank text", { ...RECAP, funFact: "   " }],
		["a number instead of a text", { ...RECAP, headline: 7 }],
		["a truncated reply", { text: JSON.stringify(RECAP), truncated: true }],
		["prose", "sorry, no recap today"],
		["an empty object", {}]
	];

	for (const [name, reply] of OTHER_FAILURES) {
		void it(`still fails on ${name}`, async () => {
			await assertInvalidOutput(generate(reply).recap);
		});
	}

	void it("does not share tolerated texts between concurrent requests", async () => {
		const tolerated = generate({ ...RECAP, funFact: text(210) });
		const broken = generate({ ...RECAP, funFact: text(900) });

		await assertInvalidOutput(broken.recap);
		assert.deepEqual(await tolerated.recap, {
			...RECAP,
			funFact: text(210)
		});
	});
});
