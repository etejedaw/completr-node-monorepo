import "../rawg/rawg-env.setup";

import assert from "node:assert/strict";
import { after, afterEach, before, describe, it, mock } from "node:test";

import { GameExternal } from "../../src/game-external/game-external.model";
import { Game } from "../../src/games/game.model";
import {
	findLibraryGamesInCatalog,
	findLibraryGamesOnline
} from "../../src/games/games.service";
import { registerIgdbRequestPacer } from "../../src/games/services/external-data-sources.service";
import { createRequestPacer } from "../../src/games/utils/create-request-pacer.util";
import { type IgdbGame } from "../../src/igdb/igdb.interface";
import {
	type RawgGameDetail,
	type RawgGameSearchResult
} from "../../src/rawg/rawg.interface";
import { useTestDatabase } from "../helpers/database.helper";
import { createScoreSource } from "../helpers/factories.helper";
import { countQueries } from "../helpers/query-counter.helper";
import {
	jsonResponse,
	rawgCatalogHandler,
	rawgFailureHandler,
	stubRawgFetch
} from "../rawg/rawg-fetch.helper";
import { seedRawgCatalog } from "../rawg/rawg-seed.helper";
import {
	createCatalogGame,
	fakeIgdb,
	igdbGame,
	igdbReleaseDate,
	linkExternal,
	providerError,
	registerFakes
} from "./external-data-fakes.helper";

const MAIN_GAME = { id: 0, type: "Main Game" };
const BUNDLE = { id: 3, type: "Bundle" };
const NOT_FOUND = { status: "not_found" };
const UNAVAILABLE = { status: "unavailable" };

useTestDatabase(async () => {
	await seedRawgCatalog();
	await createScoreSource({ code: "igdb", scale: 100, priority: 5 });
});

before(() => registerIgdbRequestPacer(createRequestPacer(0)));

after(() => {
	registerIgdbRequestPacer();
	registerFakes({});
});

afterEach(() => {
	mock.restoreAll();
	registerFakes({});
});

function rawgGame(
	id: number,
	name: string,
	released: string | null = null
): RawgGameDetail {
	return {
		id,
		slug: `rawg-${id}`,
		name,
		released,
		background_image: null,
		metacritic: null,
		rating: 0,
		playtime: 0,
		genres: [],
		tags: [],
		platforms: [],
		description_raw: null,
		website: null
	};
}

function stubRawg(games: RawgGameDetail[] = []) {
	return stubRawgFetch(
		rawgCatalogHandler({
			search: {
				count: games.length,
				next: null,
				results: games as RawgGameSearchResult[]
			},
			details: games
		})
	);
}

function registerIgdb(options: {
	steam?: Record<string, IgdbGame | IgdbGame[]>;
	search?: IgdbGame[] | Error;
	steamError?: Error;
}) {
	const igdb = fakeIgdb({
		bySteamIds: steamIds =>
			options.steamError ??
			steamIds.flatMap(steamId =>
				[options.steam?.[steamId] ?? []]
					.flat()
					.map(game => ({ steamId, game }))
			),
		search: () => options.search ?? []
	});
	registerFakes({ igdb });
	return igdb;
}

async function lookupOnline(steamId: string, title: string, allowRawg = true) {
	const { matches, rawgLookups } = await findLibraryGamesOnline(
		[{ steamId, title }],
		{ allowRawg }
	);
	return { match: matches.get(steamId), rawgLookups };
}

async function externalsOf(gameId: string) {
	const rows = await GameExternal.findAll({
		where: { gameId },
		order: [["source", "ASC"]]
	});
	return Object.fromEntries(rows.map(row => [row.source, row.externalId]));
}

function found(gameId: string, created = false) {
	return { status: "found", gameId, created };
}

function createdId(match: unknown) {
	const { status, gameId, created } = match as {
		status: string;
		gameId: string;
		created: boolean;
	};
	assert.equal(status, "found");
	assert.equal(created, true);
	return gameId;
}

void describe("findLibraryGamesInCatalog", () => {
	void it("prefers the Steam id over the title", async () => {
		const linked = await createCatalogGame("Renamed In Catalog");
		await linkExternal(linked.id, "steam", "1001");
		await createCatalogGame("Name On Steam");

		const matches = await findLibraryGamesInCatalog([
			{ steamId: "1001", title: "Name On Steam" }
		]);

		assert.deepEqual(matches.get("1001"), found(linked.id));
	});

	void it("matches titles ignoring case, accents and trademarks, never a sequel", async () => {
		const cafe = await createCatalogGame("Pokémon Café");
		await createCatalogGame("Gothicish 3");

		const matches = await findLibraryGamesInCatalog([
			{ steamId: "1101", title: "POKEMON™ CAFE®" },
			{ steamId: "1102", title: "Gothicish" }
		]);

		assert.deepEqual(matches.get("1101"), found(cafe.id));
		assert.deepEqual(matches.get("1102"), NOT_FOUND);
	});

	void it("reports variants and repeated titles as ambiguous", async () => {
		const first = await createCatalogGame("Split One", { variant: "One" });
		const second = await createCatalogGame("Split Two", { variant: "Two" });
		await linkExternal(first.id, "steam", "1201");
		await linkExternal(second.id, "steam", "1201");
		const old = await createCatalogGame("Same Name");
		const remake = await createCatalogGame("Same Name");

		const matches = await findLibraryGamesInCatalog([
			{ steamId: "1201", title: "Split" },
			{ steamId: "1202", title: "Same Name" }
		]);

		assert.deepEqual(matches.get("1201"), {
			status: "ambiguous",
			candidateIds: [first.id, second.id]
		});
		assert.deepEqual(matches.get("1202"), {
			status: "ambiguous",
			candidateIds: [old.id, remake.id].sort()
		});
	});

	void it("ignores inactive games", async () => {
		const inactive = await createCatalogGame("Retired Game", {
			isActive: false
		});
		await linkExternal(inactive.id, "steam", "1301");

		const matches = await findLibraryGamesInCatalog([
			{ steamId: "1301", title: "Retired Game" }
		]);

		assert.deepEqual(matches.get("1301"), NOT_FOUND);
	});

	void it("survives garbage ids and titles", async () => {
		const matches = await findLibraryGamesInCatalog([
			{ steamId: "\u0000'; DROP TABLE", title: "" },
			{ steamId: "abc", title: "???" }
		]);

		assert.deepEqual([...matches.values()], [NOT_FOUND, NOT_FOUND]);
		assert.equal((await findLibraryGamesInCatalog([])).size, 0);
	});

	void it("answers 5,000 rows with a fixed number of queries", async () => {
		const queries = Array.from({ length: 5000 }, (_, index) => ({
			steamId: String(5_000_000 + index),
			title: `Bulk ${index}`
		}));
		let size = 0;

		const queryCount = await countQueries(async () => {
			size = (await findLibraryGamesInCatalog(queries)).size;
		});

		assert.equal(size, 5000);
		assert.ok(queryCount <= 2, `ran ${queryCount} queries`);
	});
});

void describe("findLibraryGamesOnline by Steam id", () => {
	void it("imports the game IGDB confirms and stores both ids", async () => {
		const { rawgCalls } = stubRawg();
		const igdb = registerIgdb({
			steam: {
				"2001": igdbGame({
					id: 8001,
					name: "Confirmed Game",
					game_type: MAIN_GAME,
					first_release_date: igdbReleaseDate(2015)
				})
			}
		});

		const { match, rawgLookups } = await lookupOnline(
			"2001",
			"Some Edited Title"
		);

		const gameId = createdId(match);
		assert.deepEqual(await externalsOf(gameId), {
			igdb: "8001",
			steam: "2001"
		});
		assert.equal((await Game.findByPk(gameId))?.title, "Confirmed Game");
		assert.equal(rawgLookups, 0);
		assert.equal(rawgCalls.length, 0);
		assert.deepEqual(igdb.calls, ["steam:2001"]);
	});

	void it("asks for the whole batch once and creates a repeated game once", async () => {
		stubRawg();
		const game = igdbGame({ id: 8011, name: "Twice In Library" });
		const igdb = registerIgdb({ steam: { "2011": game, "2012": game } });

		const { matches } = await findLibraryGamesOnline(
			[
				{ steamId: "2011", title: "Twice In Library" },
				{ steamId: "2012", title: "Twice In Library" }
			],
			{ allowRawg: true }
		);

		const gameId = createdId(matches.get("2011"));
		assert.deepEqual(matches.get("2012"), found(gameId));
		assert.equal((await externalsOf(gameId)).steam, "2011");
		assert.deepEqual(igdb.calls, ["steam:2011,2012"]);
	});

	void it("links a catalog game with the same title and year without replacing its ids", async () => {
		stubRawg();
		const cataloged = await createCatalogGame("Linkable Saga", {
			releaseAt: "2015-03-01"
		});
		await linkExternal(cataloged.id, "steam", "999");
		registerIgdb({
			steam: {
				"2021": igdbGame({
					id: 8021,
					name: "Linkable Saga",
					first_release_date: igdbReleaseDate(2016)
				})
			}
		});

		const { match } = await lookupOnline("2021", "Linkable Saga (GOTY)");

		assert.deepEqual(match, found(cataloged.id));
		assert.deepEqual(await externalsOf(cataloged.id), {
			igdb: "8021",
			steam: "999"
		});
	});

	void it("does not link a namesake released in another year", async () => {
		stubRawg();
		const original = await createCatalogGame("FINAL QUEST VII", {
			code: "final-quest-vii",
			releaseAt: "1997-01-31"
		});
		registerIgdb({
			steam: {
				"2031": igdbGame({
					id: 8031,
					name: "Final Quest VII",
					first_release_date: igdbReleaseDate(2013)
				})
			}
		});

		const { match } = await lookupOnline(
			"2031",
			"FINAL QUEST VII Remaster"
		);

		assert.deepEqual(match, {
			status: "ambiguous",
			candidateIds: [original.id]
		});
		assert.deepEqual(await externalsOf(original.id), {});
	});

	void it("does not link a namesake that already has another IGDB id", async () => {
		stubRawg();
		const cataloged = await createCatalogGame("Claimed Title");
		await linkExternal(cataloged.id, "igdb", "1");
		registerIgdb({
			steam: { "2041": igdbGame({ id: 8041, name: "Claimed Title" }) }
		});

		const { match } = await lookupOnline("2041", "Claimed Title HD");

		assert.deepEqual(match, {
			status: "ambiguous",
			candidateIds: [cataloged.id]
		});
		assert.deepEqual(await externalsOf(cataloged.id), { igdb: "1" });
	});

	void it("finds a cataloged bundle and only reports the ones that are not", async () => {
		stubRawg();
		const cataloged = await createCatalogGame("Known Trilogy");
		registerIgdb({
			steam: {
				"2051": igdbGame({
					id: 8051,
					name: "Known Trilogy",
					game_type: BUNDLE
				}),
				"2052": igdbGame({
					id: 8052,
					name: "Unknown Trilogy",
					game_type: BUNDLE
				})
			}
		});

		const known = await lookupOnline("2051", "Known Trilogy Pack");
		const unknown = await lookupOnline("2052", "Unknown Trilogy");

		assert.deepEqual(known.match, found(cataloged.id));
		assert.deepEqual(unknown.match, { status: "possible_compilation" });
		assert.equal(
			await Game.count({ where: { title: "Unknown Trilogy" } }),
			0
		);
	});

	void it("looks for the title when IGDB links the Steam id to a pack with another name", async () => {
		stubRawg();
		const base = await createCatalogGame("Frontline Zero 4");
		const premiumEdition = (id: number, name: string) =>
			igdbGame({ id, name, game_type: BUNDLE });
		registerIgdb({
			steam: {
				"2055": premiumEdition(8055, "Frontline Zero 4: Premium"),
				"2056": premiumEdition(8056, "Frontline Zero 1: Revolution"),
				"2057": premiumEdition(8057, "Frontline Zero 9: Ultimate")
			},
			search: [igdbGame({ id: 8058, name: "Frontline Zero 1" })]
		});

		const cataloged = await lookupOnline("2055", "Frontline Zero 4™");
		const imported = await lookupOnline("2056", "Frontline Zero 1");
		const unknown = await lookupOnline("2057", "Frontline Zero 9");

		assert.deepEqual(cataloged.match, found(base.id));
		assert.equal(imported.match?.status, "found");
		assert.deepEqual(unknown.match, { status: "possible_compilation" });
	});

	void it("chooses by title when IGDB lists several games for one Steam id", async () => {
		stubRawg();
		const games = [
			igdbGame({ id: 8061, name: "Shared App" }),
			igdbGame({ id: 8062, name: "Shared App: Extra" })
		];
		registerIgdb({ steam: { "2061": games, "2062": games } });

		const undecided = await lookupOnline("2062", "Neither Of Them");
		const chosen = await lookupOnline("2061", "Shared App");

		assert.deepEqual(undecided.match, NOT_FOUND);
		assert.equal((await externalsOf(createdId(chosen.match))).igdb, "8061");
	});

	void it("does not bring back a deactivated game", async () => {
		stubRawg();
		await createCatalogGame("Banned Game", {
			code: "banned-game",
			isActive: false
		});
		registerIgdb({
			steam: { "2071": igdbGame({ id: 8071, name: "Banned Game" }) }
		});

		const { match } = await lookupOnline("2071", "Banned Game");

		assert.deepEqual(match, NOT_FOUND);
		assert.equal(await Game.count({ where: { code: "banned-game" } }), 1);
	});

	void it("creates one game when two imports look for it at the same time", async () => {
		stubRawg();
		registerIgdb({
			steam: { "2081": igdbGame({ id: 8081, name: "Contested Game" }) }
		});

		const lookups = await Promise.all(
			Array.from({ length: 4 }, () =>
				lookupOnline("2081", "Contested Game")
			)
		);

		const matches = lookups.map(
			({ match }) =>
				match as { status: string; gameId: string; created: boolean }
		);
		assert.deepEqual(
			matches.map(({ status }) => status),
			["found", "found", "found", "found"]
		);
		assert.equal(new Set(matches.map(({ gameId }) => gameId)).size, 1);
		assert.equal(matches.filter(({ created }) => created).length, 1);
		assert.equal(
			await Game.count({ where: { title: "Contested Game" } }),
			1
		);
		assert.equal(
			await GameExternal.count({
				where: { source: "steam", externalId: "2081" }
			}),
			1
		);
	});
});

void describe("findLibraryGamesOnline by title", () => {
	void it("imports the exact RAWG result without storing the unconfirmed Steam id", async () => {
		const { rawgCalls } = stubRawg([
			rawgGame(3002, "Exact Title 3"),
			rawgGame(3001, "Exact Title")
		]);
		registerIgdb({});

		const { match, rawgLookups } = await lookupOnline(
			"3001",
			"EXACT TITLE™"
		);

		assert.deepEqual(await externalsOf(createdId(match)), { rawg: "3001" });
		assert.equal(rawgLookups, 1);
		assert.equal(rawgCalls[0]?.searchParams.get("search"), "EXACT TITLE");
		assert.equal(
			await Game.count({ where: { title: "Exact Title 3" } }),
			0
		);
	});

	void it("goes on to IGDB when RAWG has no exact title", async () => {
		stubRawg([rawgGame(3011, "Only On Igdb 2")]);
		registerIgdb({
			search: [
				igdbGame({ id: 8111, name: "Only On Igdb" }),
				igdbGame({ id: 8112, name: "Only On Igdb 2" })
			]
		});

		const { match } = await lookupOnline("3011", "Only On Igdb");

		assert.deepEqual(await externalsOf(createdId(match)), { igdb: "8111" });
	});

	void it("does not ask RAWG when it is not allowed", async () => {
		const { rawgCalls } = stubRawg([rawgGame(3021, "Budget Spent")]);
		registerIgdb({});

		const { match, rawgLookups } = await lookupOnline(
			"3021",
			"Budget Spent",
			false
		);

		assert.deepEqual(match, NOT_FOUND);
		assert.equal(rawgLookups, 0);
		assert.equal(rawgCalls.length, 0);
	});

	void it("counts a title repeated in the batch once", async () => {
		const { rawgCalls } = stubRawg();
		registerIgdb({});

		const { matches, rawgLookups } = await findLibraryGamesOnline(
			[
				{ steamId: "3031", title: "Nobody Knows" },
				{ steamId: "3032", title: "NOBODY KNOWS®" },
				{ steamId: "3033", title: "???" }
			],
			{ allowRawg: true }
		);

		assert.deepEqual(
			[...matches.values()],
			[NOT_FOUND, NOT_FOUND, NOT_FOUND]
		);
		assert.equal(rawgLookups, 1);
		assert.equal(rawgCalls.length, 1);
	});

	void it("only offers catalog games when several results share the title", async () => {
		const linked = await createCatalogGame("Doppel (1998)");
		await linkExternal(linked.id, "rawg", "3041");
		stubRawg([rawgGame(3041, "Doppel"), rawgGame(3042, "Doppel")]);
		registerIgdb({});
		const known = await lookupOnline("3041", "Doppel");
		mock.restoreAll();
		stubRawg([rawgGame(3043, "Stranger"), rawgGame(3044, "Stranger")]);
		const unknown = await lookupOnline("3043", "Stranger");

		assert.deepEqual(known.match, {
			status: "ambiguous",
			candidateIds: [linked.id]
		});
		assert.deepEqual(unknown.match, NOT_FOUND);
	});

	void it("reports a bundle found by title and skips DLC and mods", async () => {
		stubRawg();
		registerIgdb({
			search: [
				igdbGame({
					id: 8151,
					name: "Boxed Set",
					game_type: { id: 1, type: "DLC" }
				}),
				igdbGame({ id: 8152, name: "Boxed Set", game_type: BUNDLE })
			]
		});

		const { match } = await lookupOnline("3051", "Boxed Set");

		assert.deepEqual(match, { status: "possible_compilation" });
	});
});

void describe("findLibraryGamesOnline with a source down", () => {
	void it("is unavailable, not missing, when either source fails", async () => {
		stubRawgFetch(rawgFailureHandler(503));
		registerIgdb({});
		const withoutRawg = await lookupOnline("4001", "Rawg Is Down");
		mock.restoreAll();
		stubRawg();
		registerIgdb({ search: providerError("IGDB_REQUEST_ERROR") });
		const withoutIgdbSearch = await lookupOnline("4002", "Search Is Down");
		registerIgdb({ steamError: providerError("IGDB_REQUEST_ERROR") });
		const withoutSteamIds = await lookupOnline("4003", "Ids Are Down");

		assert.deepEqual(withoutRawg.match, UNAVAILABLE);
		assert.deepEqual(withoutIgdbSearch.match, UNAVAILABLE);
		assert.deepEqual(withoutSteamIds.match, UNAVAILABLE);
	});

	void it("still finds the game in the source that answers", async () => {
		stubRawgFetch(rawgFailureHandler(503));
		registerIgdb({
			search: [igdbGame({ id: 8211, name: "Rescued Title" })]
		});

		const { match } = await lookupOnline("4011", "Rescued Title");

		assert.deepEqual(await externalsOf(createdId(match)), { igdb: "8211" });
	});

	void it("falls back to IGDB when the RAWG detail fails", async () => {
		stubRawgFetch(url =>
			url.pathname === "/api/games"
				? jsonResponse({
						count: 1,
						next: null,
						results: [rawgGame(4021, "Broken Detail")]
					})
				: jsonResponse({}, 500)
		);
		registerIgdb({
			search: [igdbGame({ id: 8221, name: "Broken Detail" })]
		});

		const { match } = await lookupOnline("4021", "Broken Detail");

		assert.deepEqual(await externalsOf(createdId(match)), { igdb: "8221" });
	});

	void it("stops asking sources that are rate limited", async () => {
		const { rawgCalls } = stubRawgFetch(rawgFailureHandler(429));
		const igdb = registerIgdb({
			steamError: providerError("IGDB_RATE_LIMITED")
		});
		const queries = Array.from({ length: 25 }, (_, index) => ({
			steamId: String(4100 + index),
			title: `Limited ${index}`
		}));

		const { matches, rawgLookups } = await findLibraryGamesOnline(queries, {
			allowRawg: true
		});

		assert.equal(matches.size, 25);
		for (const match of matches.values())
			assert.deepEqual(match, UNAVAILABLE);
		assert.equal(rawgCalls.length, 1);
		assert.equal(rawgLookups, 1);
		assert.equal(igdb.calls.length, 1);
	});

	void it("is unavailable when no source can be asked", async () => {
		stubRawg();

		const { match } = await lookupOnline("4201", "Nobody To Ask", false);

		assert.deepEqual(match, UNAVAILABLE);
	});

	void it("keeps the rest of the batch when one game cannot be imported", async () => {
		stubRawg();
		registerIgdb({
			steam: {
				"4301": igdbGame({ id: 8301, name: "x".repeat(300) }),
				"4302": igdbGame({ id: 8302, name: "Healthy Neighbour" })
			}
		});

		const { matches } = await findLibraryGamesOnline(
			[
				{ steamId: "4301", title: "Too Long" },
				{ steamId: "4302", title: "Healthy Neighbour" }
			],
			{ allowRawg: true }
		);

		assert.deepEqual(matches.get("4301"), UNAVAILABLE);
		createdId(matches.get("4302"));
	});
});
