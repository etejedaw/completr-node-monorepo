import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	LibraryCatalog,
	toCatalogMatch
} from "../../../src/games/services/library-catalog.service";
import { LibraryLookupSource } from "../../../src/games/services/library-lookup-source.service";
import { normalizeGameTitle } from "../../../src/games/utils/normalize-game-title.util";
import { toSearchableTitle } from "../../../src/games/utils/to-searchable-title.util";
import { providerError } from "../external-data-fakes.helper";

function catalogGame(id: string, title: string, isActive = true) {
	return { id, title, code: `code-${id}`, releaseAt: null, isActive };
}

void describe("library titles", () => {
	for (const [left, right] of [
		["DARK SOULS™ II", "Dark Souls II"],
		["Pokémon® Café", "POKEMON CAFE"],
		["Tom Clancy’s The Division®", "Tom Clancy's The Division"],
		["  NieR:Automata™ ", "nier automata"]
	] as const)
		void it(`treats "${left}" and "${right}" as the same title`, () => {
			assert.equal(normalizeGameTitle(left), normalizeGameTitle(right));
		});

	void it("does not confuse a title with its sequel", () => {
		assert.notEqual(
			normalizeGameTitle("Risen"),
			normalizeGameTitle("Risen 3")
		);
	});

	void it("removes the trademark symbols before searching online", () => {
		assert.equal(
			toSearchableTitle(" DARK SOULS™  II® © "),
			"DARK SOULS II"
		);
	});
});

void describe("LibraryCatalog", () => {
	void it("only finds active games by title but knows the inactive ones", () => {
		const catalog = new LibraryCatalog([
			catalogGame("1", "Risen"),
			catalogGame("2", "RISEN®"),
			catalogGame("3", "Risen", false)
		]);

		assert.deepEqual(
			catalog.findActiveByTitle("risen").map(({ id }) => id),
			["1", "2"]
		);
		assert.deepEqual(catalog.keepActiveIds(["3", "1", "1", "9"]), ["1"]);
		assert.equal(catalog.has("3"), true);
		assert.equal(catalog.findByCode("code-3")?.isActive, false);
	});

	void it("never matches titles made only of symbols", () => {
		const catalog = new LibraryCatalog([catalogGame("1", "!!!")]);

		assert.deepEqual(catalog.findActiveByTitle("???"), []);
		assert.deepEqual(catalog.findActiveByTitle(""), []);
	});

	void it("describes none, one and many games", () => {
		assert.deepEqual(toCatalogMatch([]), { status: "not_found" });
		assert.deepEqual(toCatalogMatch(["a"]), {
			status: "found",
			gameId: "a",
			created: false
		});
		assert.deepEqual(toCatalogMatch(["a", "b"]), {
			status: "ambiguous",
			candidateIds: ["a", "b"]
		});
	});
});

void describe("LibraryLookupSource", () => {
	const fail = (code: string) => () => Promise.reject(providerError(code));

	void it("stops asking after a rate limit", async () => {
		const source = new LibraryLookupSource("igdb");
		let requests = 0;

		assert.equal(await source.ask(fail("IGDB_RATE_LIMITED")), null);
		assert.equal(await source.ask(() => Promise.resolve(++requests)), null);

		assert.equal(source.isPaused, true);
		assert.equal(requests, 0);
	});

	void it("stops after three failures in a row and forgets them after an answer", async () => {
		const source = new LibraryLookupSource("rawg");
		await source.ask(fail("RAWG_REQUEST_ERROR"));
		await source.ask(fail("RAWG_REQUEST_ERROR"));
		assert.equal(await source.ask(() => Promise.resolve("ok")), "ok");
		await source.ask(fail("RAWG_REQUEST_ERROR"));
		await source.ask(fail("RAWG_REQUEST_ERROR"));
		assert.equal(source.isPaused, false);

		await source.ask(fail("RAWG_REQUEST_ERROR"));

		assert.equal(source.isPaused, true);
	});
});
