import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { ExternalDataAttempt } from "../../src/external-data-attempts/external-data-attempt.model";
import * as externalDataAttemptsService from "../../src/external-data-attempts/external-data-attempts.service";
import { GameExternal } from "../../src/game-external/game-external.model";
import * as gameExternalService from "../../src/game-external/game-external.service";
import { Game } from "../../src/games/game.model";
import { EXTERNAL_ID_LOOKUP_BATCH_SIZE } from "../../src/games/games.constants";
import * as gamesService from "../../src/games/games.service";
import {
	type CatalogedExternalGame,
	type ExternalIdsReport
} from "../../src/games/games-external-data.interface";
import { WikidataClient } from "../../src/wikidata/wikidata.provider";
import { truncateAllTables, useTestDatabase } from "../helpers/database.helper";
import {
	buildClient,
	createFakeClock,
	scriptedFetch
} from "../scraping/scraping-fakes";
import { captureRejection } from "../unit-helpers/mocks";
import {
	createCatalogGame,
	linkExternal,
	providerError
} from "./external-data-fakes.helper";

useTestDatabase();

beforeEach(truncateAllTables);

afterEach(() => {
	gamesService.registerExternalDataSources({});
});

let nextItem = 1;

function wikidataGame({
	externalIds,
	...overrides
}: Partial<Omit<CatalogedExternalGame, "externalIds">> & {
	externalIds: Partial<CatalogedExternalGame["externalIds"]>;
}): CatalogedExternalGame {
	return {
		itemId: `Q${nextItem++}`,
		labels: [],
		releaseYear: null,
		rawgSlugs: [],
		...overrides,
		externalIds: {
			hltb: [],
			opencritic: [],
			steam: [],
			metacritic: [],
			...externalIds
		}
	};
}

function registerWikidata(
	games: CatalogedExternalGame[],
	beforeAnswer: (call: number) => void | Promise<void> = () => undefined
) {
	const calls: { by: "slug" | "title"; keys: string[] }[] = [];
	const answer = async (by: "slug" | "title", keys: readonly string[]) => {
		calls.push({ by, keys: [...keys] });
		await beforeAnswer(calls.length);
		return games.filter(game =>
			(by === "slug" ? game.rawgSlugs : game.labels).some(key =>
				keys.includes(key)
			)
		);
	};
	gamesService.registerExternalDataSources({
		externalIdResolver: {
			findGamesByRawgSlugs: slugs => answer("slug", slugs),
			findGamesByTitles: titles => answer("title", titles)
		}
	});
	return calls;
}

function complete(
	options: Partial<
		Parameters<typeof gamesService.completeExternalIds>[0]
	> = {}
) {
	return gamesService.completeExternalIds({
		isCancelled: () => false,
		onProgress: () => undefined,
		...options
	});
}

async function externalsOf(gameId: string) {
	const rows = await GameExternal.findAll({ where: { gameId } });
	return Object.fromEntries(rows.map(row => [row.source, row.externalId]));
}

async function attemptsOf(gameId: string) {
	const attempts = await externalDataAttemptsService.findAll();
	return attempts
		.filter(attempt => attempt.gameId === gameId)
		.map(attempt => attempt.source)
		.sort();
}

function createManyGames(count: number) {
	return Game.bulkCreate(
		Array.from({ length: count }, (_, index) => {
			const name = `game-${String(index).padStart(4, "0")}`;
			return { title: name, code: name };
		})
	);
}

const NONE = { hltb: 0, opencritic: 0, steam: 0, metacritic: 0 };

void describe("completeExternalIds matching", () => {
	void it("stores the four ids by slug and looks up by title only what the slug missed", async () => {
		const hades = await createCatalogGame("Hades", { code: "hades" });
		const celeste = await createCatalogGame("Celeste", {
			code: "celeste-2018",
			releaseAt: "2018-01-25"
		});
		const unknown = await createCatalogGame("Zzz", { code: "zzz" });
		const calls = registerWikidata([
			wikidataGame({
				rawgSlugs: ["hades"],
				externalIds: {
					hltb: ["62941"],
					opencritic: ["10037"],
					steam: ["1145360"],
					metacritic: ["hades"]
				}
			}),
			wikidataGame({
				labels: ["Celeste"],
				releaseYear: 2018,
				externalIds: { hltb: ["42818"], steam: ["1", "2"] }
			})
		]);

		const report = await complete();

		assert.deepEqual(await externalsOf(hades.id), {
			hltb: "62941",
			opencritic: "10037",
			steam: "1145360",
			metacritic: "hades"
		});
		assert.deepEqual(await externalsOf(celeste.id), { hltb: "42818" });
		assert.deepEqual(await externalsOf(unknown.id), {});
		assert.deepEqual(calls, [
			{ by: "slug", keys: ["celeste-2018", "hades", "zzz"] },
			{ by: "title", keys: ["Celeste", "Zzz"] }
		]);
		assert.deepEqual(report, {
			candidates: 3,
			processed: 3,
			added: { hltb: 2, opencritic: 1, steam: 1, metacritic: 1 },
			ambiguous: { ...NONE, steam: 1 },
			notFound: 1,
			cancelled: false
		});
	});

	void it("ignores inactive and complete games and never changes an existing id", async () => {
		const inactive = await createCatalogGame("Off", {
			code: "off",
			isActive: false
		});
		const full = await createCatalogGame("Full", { code: "full" });
		for (const source of [
			"hltb",
			"opencritic",
			"steam",
			"metacritic"
		] as const)
			await linkExternal(full.id, source, "1");
		const partial = await createCatalogGame("Partial", { code: "partial" });
		await linkExternal(partial.id, "hltb", "777");
		const calls = registerWikidata([
			wikidataGame({
				rawgSlugs: ["off", "full", "partial"],
				externalIds: { hltb: ["5"], steam: ["6"] }
			})
		]);

		const report = await complete();

		assert.deepEqual(calls, [{ by: "slug", keys: ["partial"] }]);
		assert.deepEqual(await externalsOf(inactive.id), {});
		assert.deepEqual(await externalsOf(partial.id), {
			hltb: "777",
			steam: "6"
		});
		assert.equal(report.candidates, 1);
		assert.deepEqual(report.added, { ...NONE, steam: 1 });
	});

	void it("does not store malformed ids nor homonyms from another year", async () => {
		const prey = await createCatalogGame("Prey", {
			code: "prey-2017",
			releaseAt: "2017-05-05"
		});
		const bad = await createCatalogGame("Bad", { code: "bad" });
		registerWikidata([
			wikidataGame({
				labels: ["Prey"],
				releaseYear: 2006,
				externalIds: { hltb: ["1"] }
			}),
			wikidataGame({
				rawgSlugs: ["bad"],
				externalIds: {
					hltb: ["x1"],
					opencritic: ["game/463"],
					steam: ["0"],
					metacritic: ["tv/bad"]
				}
			})
		]);

		const report = await complete();

		assert.deepEqual(await externalsOf(prey.id), {});
		assert.deepEqual(await externalsOf(bad.id), {});
		assert.equal(report.notFound, 2);
		assert.deepEqual(report.ambiguous, NONE);
	});

	void it("shares an id between labelled variants but not with an unlabelled game", async () => {
		const owner = await createCatalogGame("Remake", {
			code: "remake",
			variant: "PS4"
		});
		await linkExternal(owner.id, "hltb", "10");
		const variant = await createCatalogGame("Remake Intergrade", {
			code: "remake-intergrade",
			variant: "PS5"
		});
		const plain = await createCatalogGame("Remake Copy", {
			code: "remake-copy"
		});
		registerWikidata([
			wikidataGame({
				rawgSlugs: ["remake-intergrade"],
				externalIds: { hltb: ["10"] }
			})
		]);
		const first = await complete();

		registerWikidata([
			wikidataGame({
				rawgSlugs: ["remake-copy"],
				externalIds: { hltb: ["10"] }
			})
		]);
		const second = await complete();

		assert.deepEqual(await externalsOf(variant.id), { hltb: "10" });
		assert.equal(first.added.hltb, 1);
		assert.deepEqual(await externalsOf(plain.id), {});
		assert.deepEqual(second.ambiguous, { ...NONE, hltb: 1 });
	});
});

void describe("completeExternalIds under concurrent changes", () => {
	void it("keeps the id that a moderator adds while Wikidata answers", async () => {
		const game = await createCatalogGame("Hades", { code: "hades" });
		registerWikidata(
			[
				wikidataGame({
					rawgSlugs: ["hades"],
					externalIds: { hltb: ["1"], steam: ["2"] }
				})
			],
			async () => {
				await linkExternal(game.id, "hltb", "999");
			}
		);

		const report = await complete();

		assert.deepEqual(await externalsOf(game.id), {
			hltb: "999",
			steam: "2"
		});
		assert.deepEqual(report.added, { ...NONE, steam: 1 });
	});

	void it("skips games deleted or deactivated while Wikidata answers", async () => {
		const deleted = await createCatalogGame("Deleted", { code: "deleted" });
		const hidden = await createCatalogGame("Hidden", { code: "hidden" });
		const kept = await createCatalogGame("Kept", { code: "kept" });
		registerWikidata(
			[
				wikidataGame({
					rawgSlugs: ["deleted"],
					externalIds: { hltb: ["1"] }
				}),
				wikidataGame({
					rawgSlugs: ["hidden"],
					externalIds: { hltb: ["2"] }
				}),
				wikidataGame({
					rawgSlugs: ["kept"],
					externalIds: { hltb: ["3"] }
				})
			],
			async () => {
				await deleted.destroy();
				await hidden.update({ isActive: false });
			}
		);

		const report = await complete();

		assert.equal(await GameExternal.count(), 1);
		assert.deepEqual(await externalsOf(kept.id), { hltb: "3" });
		assert.deepEqual(report.added, { ...NONE, hltb: 1 });
	});

	void it("adds each id once when it is started twice at the same time", async () => {
		await createCatalogGame("Hades", { code: "hades" });
		registerWikidata([
			wikidataGame({
				rawgSlugs: ["hades"],
				externalIds: { hltb: ["1"], metacritic: ["hades"] }
			})
		]);

		const reports = await Promise.all([complete(), complete()]);

		assert.equal(await GameExternal.count(), 2);
		assert.equal(
			reports.reduce((total, { added }) => total + added.hltb, 0),
			1
		);
	});

	void it("createMissing returns only the rows it inserted", async () => {
		const game = await createCatalogGame("Hades");
		await linkExternal(game.id, "hltb", "1");

		const created = await gameExternalService.createMissing([
			{ gameId: game.id, source: "hltb", externalId: "2" },
			{ gameId: game.id, source: "steam", externalId: "3" }
		]);

		assert.deepEqual(
			created.map(({ source, externalId }) => [source, externalId]),
			[["steam", "3"]]
		);
		assert.deepEqual(await externalsOf(game.id), { hltb: "1", steam: "3" });
		assert.deepEqual(await gameExternalService.createMissing([]), []);
	});
});

void describe("completeExternalIds and the attempts on hold", () => {
	void it("clears the hold only of the sources whose id was inserted", async () => {
		const hades = await createCatalogGame("Hades", { code: "hades" });
		const other = await createCatalogGame("Other", { code: "other" });
		for (const source of ["hltb", "metacritic", "igdb"] as const) {
			await externalDataAttemptsService.record(
				hades.id,
				source,
				"not_found"
			);
			await externalDataAttemptsService.record(
				other.id,
				source,
				"ambiguous"
			);
		}
		registerWikidata([
			wikidataGame({
				rawgSlugs: ["hades"],
				externalIds: { hltb: ["1"], steam: ["2"] }
			}),
			wikidataGame({
				rawgSlugs: ["other"],
				externalIds: { hltb: ["7", "8"], steam: ["3"] }
			})
		]);

		await complete();

		assert.deepEqual(await attemptsOf(hades.id), ["igdb", "metacritic"]);
		assert.deepEqual(await attemptsOf(other.id), [
			"hltb",
			"igdb",
			"metacritic"
		]);
	});

	void it("keeps the hold when somebody else inserted the id first", async () => {
		const game = await createCatalogGame("Hades", { code: "hades" });
		await externalDataAttemptsService.record(game.id, "hltb", "no_data");
		registerWikidata(
			[
				wikidataGame({
					rawgSlugs: ["hades"],
					externalIds: { hltb: ["1"], metacritic: ["hades"] }
				})
			],
			async () => {
				await linkExternal(game.id, "hltb", "999");
			}
		);

		await complete();

		assert.deepEqual(await attemptsOf(game.id), ["hltb"]);
	});

	void it("makes the game a candidate of the nightly refresh again", async () => {
		const game = await createCatalogGame("Hades", { code: "hades" });
		for (const source of ["hltb", "metacritic"] as const)
			await externalDataAttemptsService.record(
				game.id,
				source,
				"not_found"
			);
		registerWikidata([
			wikidataGame({
				rawgSlugs: ["hades"],
				externalIds: { hltb: ["1"] }
			})
		]);
		const before = await gamesService.findGamesMissingExternalData();

		await complete();

		const after = await gamesService.findGamesMissingExternalData();
		assert.deepEqual(before.candidates, []);
		assert.deepEqual(
			after.candidates.map(({ sources }) => sources),
			[["hltb"]]
		);
	});

	void it("stores neither ids nor cleared holds when clearing fails", async context => {
		const game = await createCatalogGame("Hades", { code: "hades" });
		await externalDataAttemptsService.record(game.id, "hltb", "not_found");
		registerWikidata([
			wikidataGame({
				rawgSlugs: ["hades"],
				externalIds: { hltb: ["1"] }
			})
		]);
		context.mock.method(ExternalDataAttempt, "destroy", () =>
			Promise.reject(new Error("connection lost"))
		);

		await captureRejection(complete());

		assert.deepEqual(await externalsOf(game.id), {});
		assert.deepEqual(await attemptsOf(game.id), ["hltb"]);
	});
});

void describe("completeExternalIds batches", () => {
	const total = EXTERNAL_ID_LOOKUP_BATCH_SIZE + 5;
	const everyGame = () =>
		Array.from({ length: total }, (_, index) =>
			wikidataGame({
				rawgSlugs: [`game-${String(index).padStart(4, "0")}`],
				externalIds: { hltb: [String(index + 1)] }
			})
		);

	void it("stops between batches when cancelled and keeps what it stored", async () => {
		await createManyGames(total);
		const calls = registerWikidata(everyGame());
		let checks = 0;

		const report = await complete({
			isCancelled: () => Promise.resolve(++checks > 1)
		});

		assert.equal(calls.length, 1);
		assert.equal(report.cancelled, true);
		assert.equal(report.processed, EXTERNAL_ID_LOOKUP_BATCH_SIZE);
		assert.equal(await GameExternal.count(), EXTERNAL_ID_LOOKUP_BATCH_SIZE);
	});

	void it("does not call Wikidata when it is already cancelled", async () => {
		await createCatalogGame("Hades");
		const calls = registerWikidata([]);

		const report = await complete({ isCancelled: () => true });

		assert.equal(calls.length, 0);
		assert.equal(report.cancelled, true);
		assert.equal(report.processed, 0);
	});

	void it("keeps the first batch, reports it and rethrows when the second one fails; a rerun finishes", async () => {
		await createManyGames(total);
		registerWikidata(everyGame(), call => {
			if (call === 2) throw providerError("WIKIDATA_RATE_LIMITED");
		});
		const progress: ExternalIdsReport[] = [];

		const error = await captureRejection(
			complete({
				onProgress: report => {
					progress.push(report);
				}
			})
		);

		assert.equal(
			(error as { code?: string }).code,
			"WIKIDATA_RATE_LIMITED"
		);
		assert.deepEqual(
			progress.map(({ processed, added }) => [processed, added.hltb]),
			[
				[0, 0],
				[EXTERNAL_ID_LOOKUP_BATCH_SIZE, EXTERNAL_ID_LOOKUP_BATCH_SIZE]
			]
		);
		assert.equal(await GameExternal.count(), EXTERNAL_ID_LOOKUP_BATCH_SIZE);

		registerWikidata(everyGame());
		const rerun = await complete();
		assert.equal(rerun.added.hltb, 5);
		assert.equal(await GameExternal.count(), total);
	});

	void it("processes only the first games when there is a limit", async () => {
		await createManyGames(5);
		const calls = registerWikidata(everyGame());

		const report = await complete({ limit: 2 });

		assert.deepEqual(calls, [
			{ by: "slug", keys: ["game-0000", "game-0001"] }
		]);
		assert.equal(report.candidates, 5);
		assert.equal(report.processed, 2);
	});

	void it("finishes without calls when the catalog is empty", async () => {
		const calls = registerWikidata([]);

		const report = await complete();

		assert.equal(calls.length, 0);
		assert.equal(report.candidates, 0);
		assert.equal(report.cancelled, false);
	});
});

void describe("completeExternalIds source", () => {
	void it("fails as unavailable when no resolver is registered", async () => {
		const error = await captureRejection(complete());

		assert.equal(
			(error as { code?: string }).code,
			"GAME_EXTERNAL_DATA_SOURCE_UNAVAILABLE"
		);
	});

	void it("works with the Wikidata client as the registered resolver", async () => {
		const game = await createCatalogGame("Hades", { code: "hades" });
		const clock = createFakeClock();
		const direct = "http://www.wikidata.org/prop/direct/";
		const bindings = [
			["P9968", "hades"],
			["P2816", "62941"]
		].map(([property, value]) => ({
			item: { value: "Q1" },
			property: { value: `${direct}${property}` },
			value: { value }
		}));
		const { fetch } = scriptedFetch(clock, [
			new Response(JSON.stringify({ results: { bindings } }))
		]);
		gamesService.registerExternalDataSources({
			externalIdResolver: new WikidataClient(buildClient(clock, fetch))
		});

		await complete();

		assert.deepEqual(await externalsOf(game.id), { hltb: "62941" });
	});
});
