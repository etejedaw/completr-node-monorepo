import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, describe, it } from "node:test";

import { Activity } from "../../src/activity/activity.model";
import { libraryImportRetryLimiter } from "../../src/common/config/rate-limiter.config";
import { ServiceError } from "../../src/common/errors/service-error";
import { GameShelf } from "../../src/game-shelf/game-shelf.model";
import { Game } from "../../src/games/game.model";
import { type LibraryGameMatch } from "../../src/games/games-library-lookup.interface";
import { LibraryImport } from "../../src/library-imports/library-import.model";
import { LibraryImportRow } from "../../src/library-imports/library-import-row.model";
import {
	claimNextImport,
	processLibraryImport,
	registerLibraryImportDependencies
} from "../../src/library-imports/services/library-import-processor.service";
import {
	startLibraryImportQueue,
	wakeLibraryImportQueue,
	whenLibraryImportsIdle
} from "../../src/library-imports/services/library-import-queue.service";
import {
	createLibraryImport,
	retryLibraryImport
} from "../../src/library-imports/services/library-imports.service";
import { type Platform } from "../../src/platforms/platform.model";
import { PremiumGrant } from "../../src/premium-access/premium-grant.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createBacklog,
	createGame,
	createGameScore,
	createGameTime,
	createPlatform,
	createScoreSource,
	createShelfEntries
} from "../helpers/factories.helper";
import {
	createSteamPlatform,
	csvOf,
	fakeLookups,
	importAndWait,
	importRows,
	IMPORTS_PATH,
	latestImport,
	postAction,
	resultsOf,
	upload
} from "./library-imports.helper";

const FREE_SHELF_LIMIT = 250;
const LARGE_IMPORT_ROWS = 5000;
const LARGE_IMPORT_MAX_MS = 20_000;

let steam: Platform;
let lookups: ReturnType<typeof fakeLookups>;
let owner: Account;

useTestDatabase(async () => {
	steam = await createSteamPlatform();
	await createScoreSource({ code: "metacritic", scale: 100, priority: 1 });
});

beforeEach(async () => {
	lookups = fakeLookups();
	owner = await createUserWithSession();
});

afterEach(async () => {
	await whenLibraryImportsIdle();
});

after(() => registerLibraryImportDependencies({}));

function shelfOf(userId = owner.user.id) {
	return GameShelf.findAll({
		where: { userId },
		order: [
			["createdAt", "ASC"],
			["id", "ASC"]
		]
	});
}

async function fillShelf(count: number) {
	const [game, platform] = await Promise.all([
		createGame(),
		createPlatform()
	]);
	await createShelfEntries(owner.user.id, game.id, platform.id, count);
}

function errorCode(response: { body: unknown }) {
	return (response.body as { type: string }).type;
}

function rowsFrom(entries: { steamId: string }[]): [string, string][] {
	return entries.map(({ steamId }) => [`Game ${steamId}`, steamId]);
}

void describe("uploading a library", () => {
	void it("adds the games to My Shelf on Steam in the order of the file, without activity", async () => {
		const entries = await lookups.addCatalogGames(3);
		lookups.online.set("2000", {
			status: "found",
			gameId: entries[0]!.game.id,
			created: false
		});

		const finished = await importAndWait(
			owner.authorization,
			csvOf([["Online first", 2000], ...rowsFrom(entries)]),
			{ is_public: "false" }
		);

		assert.equal(finished.status, "completed");
		assert.equal(finished.totalRows, 4);
		assert.equal(finished.processedRows, 4);
		assert.equal(finished.counts.added, 3);
		assert.equal(finished.counts.already_owned, 1);
		assert.equal(finished.isPublic, false);
		assert.ok(finished.completedAt);
		const shelf = await shelfOf();
		assert.deepEqual(
			shelf.map(({ gameId }) => gameId),
			entries.map(({ game }) => game.id)
		);
		assert.ok(
			shelf.every(
				entry => entry.platformId === steam.id && !entry.isPublic
			)
		);
		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			0
		);
	});

	void it("logs every kind of row with its reason", async () => {
		const [found] = await lookups.addCatalogGames(1);
		lookups.catalog.set("2", {
			status: "ambiguous",
			candidateIds: [found!.game.id]
		});
		lookups.online.set("3", { status: "possible_compilation" });
		lookups.online.set("4", { status: "unavailable" });

		const finished = await importAndWait(
			owner.authorization,
			`\uFEFFgame,id,hours,last_played\r\n"Found, ""the"" game",${found!.steamId},,\r\nAmbiguous,2\r\nPack,3\r\nDown,4\r\nUnknown,5\r\nUnknown again,5\r\n,6\r\nNo id,x\r\n`
		);
		const { rows, total } = await importRows(
			owner.authorization,
			finished.id
		);

		assert.equal(total, 8);
		assert.equal(rows[0]?.title, 'Found, "the" game');
		assert.equal(rows[0]?.game?.id, found!.game.id);
		assert.deepEqual(
			rows.map(({ result, reason }) => [result, reason]),
			[
				["added", null],
				["ambiguous", null],
				["not_found", "possible_compilation"],
				["source_unavailable", null],
				["not_found", null],
				["duplicate", null],
				["invalid", "missing_title"],
				["invalid", "invalid_steam_id"]
			]
		);

		const filtered = await importRows(owner.authorization, finished.id, {
			result: "not_found",
			limit: 1,
			offset: 1
		});
		assert.equal(filtered.total, 2);
		assert.deepEqual(
			filtered.rows.map(({ title }) => title),
			["Unknown"]
		);
	});

	void it("rejects bad files without leaving an import behind", async () => {
		const cases: [string | Buffer, string, number, string][] = [
			["", "text/csv", 400, "LIBRARY_IMPORT_EMPTY_FILE"],
			["game,id\n", "text/csv", 400, "LIBRARY_IMPORT_EMPTY_FILE"],
			["<html></html>", "text/csv", 400, "LIBRARY_IMPORT_INVALID_FILE"],
			[
				csvOf([["Portal", 400]]),
				"text/plain",
				400,
				"LIBRARY_IMPORT_INVALID_FILE"
			],
			[
				'{"game":"Portal"}',
				"application/json",
				400,
				"LIBRARY_IMPORT_INVALID_FILE"
			],
			[
				csvOf(
					Array.from({ length: 5001 }, (_, index) => ["G", index + 1])
				),
				"text/csv",
				400,
				"LIBRARY_IMPORT_TOO_MANY_ROWS"
			],
			[
				`game,id\n${"x".repeat(1024 * 1024)},1`,
				"text/csv",
				413,
				"LIBRARY_IMPORT_FILE_TOO_LARGE"
			]
		];
		for (const [file, contentType, status, code] of cases) {
			const response = await api()
				.post(IMPORTS_PATH)
				.set("Authorization", owner.authorization)
				.set("Content-Type", contentType)
				.send(file);
			assert.equal(response.status, status, code);
			assert.equal(errorCode(response), code);
		}

		assert.equal((await latestImport(owner.authorization)).import, null);
	});

	void it("rejects an unknown visibility and a missing session", async () => {
		const file = csvOf([["Portal", 400]]);
		const badQuery = await upload(owner.authorization, file, {
			is_public: "maybe"
		});
		assert.equal(badQuery.status, 422);
		assert.equal((await upload("Bearer nope", file)).status, 401);
	});

	void it("lets only one of several simultaneous uploads win", async () => {
		const [entry] = await lookups.addCatalogGames(1);
		const file = csvOf(rowsFrom([entry!]));

		const responses = await Promise.all(
			Array.from({ length: 4 }, () => upload(owner.authorization, file))
		);
		await whenLibraryImportsIdle();

		const winners = responses.filter(({ status }) => status === 201);
		const losers = responses.filter(({ status }) => status === 409);
		assert.equal(winners.length + losers.length, 4);
		assert.ok(winners.length >= 1);
		assert.ok(
			losers.every(
				response =>
					errorCode(response) === "LIBRARY_IMPORT_ALREADY_ACTIVE"
			)
		);
		assert.equal((await shelfOf()).length, 1);
	});

	void it("answers 409 to a second tab while the first import runs", async () => {
		const gate = Promise.withResolvers<null>();
		lookups = fakeLookups({
			findGamesInCatalog: async () => {
				await gate.promise;
				return new Map();
			}
		});
		await upload(owner.authorization, csvOf([["Portal", 400]])).expect(201);

		const second = await upload(
			owner.authorization,
			csvOf([["Portal", 400]])
		);
		const { import: active } = await latestImport(owner.authorization);
		const blocked = await Promise.all([
			postAction(owner.authorization, `${active.id}/undo`),
			postAction(owner.authorization, `${active.id}/retry`)
		]);
		gate.resolve(null);

		assert.equal(errorCode(second), "LIBRARY_IMPORT_ALREADY_ACTIVE");
		assert.deepEqual(blocked.map(errorCode), [
			"LIBRARY_IMPORT_NOT_FINISHED",
			"LIBRARY_IMPORT_NOT_FINISHED"
		]);
	});
});

void describe("My Shelf rules", () => {
	void it("keeps what the user already has and adds the Steam copy of other platforms", async () => {
		const [onSteam, elsewhere] = await lookups.addCatalogGames(2);
		const otherPlatform = await createPlatform();
		await createShelfEntries(owner.user.id, onSteam!.game.id, steam.id, 2);
		await createShelfEntries(
			owner.user.id,
			elsewhere!.game.id,
			otherPlatform.id,
			1
		);

		const finished = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom([onSteam!, elsewhere!])),
			{ is_public: "false" }
		);

		assert.equal(finished.counts.already_owned, 1);
		assert.equal(finished.counts.added, 1);
		const shelf = await shelfOf();
		assert.equal(shelf.length, 4);
		assert.equal(shelf.filter(({ isPublic }) => isPublic).length, 3);
	});

	void it("stops at the free limit without asking external sources for the rest", async () => {
		await fillShelf(FREE_SHELF_LIMIT - 2);
		const entries = await lookups.addCatalogGames(4);
		const [owned] = await lookups.addCatalogGames(1, 9000);
		await GameShelf.destroy({
			where: { userId: owner.user.id },
			limit: 1
		});
		await createShelfEntries(owner.user.id, owned!.game.id, steam.id, 1);

		const finished = await importAndWait(
			owner.authorization,
			csvOf([
				...rowsFrom(entries),
				...Array.from({ length: 200 }, (_, index): [string, number] => [
					"Unknown",
					50_000 + index
				]),
				["Owned", owned!.steamId]
			])
		);

		const { rows } = await importRows(owner.authorization, finished.id);
		assert.deepEqual(resultsOf(rows).slice(0, 4), [
			"added",
			"added",
			"limit_reached",
			"limit_reached"
		]);
		assert.equal(rows[2]?.game?.id, entries[2]!.game.id);
		assert.equal(finished.counts.already_owned, 1);
		assert.equal(finished.counts.pending, 0);
		assert.ok(finished.counts.limit_reached >= 2 + 200 - 25);
		assert.ok(lookups.onlineCalls.length <= 1);
		assert.deepEqual((await latestImport(owner.authorization)).shelf, {
			used: FREE_SHELF_LIMIT,
			limit: FREE_SHELF_LIMIT
		});
	});

	void it("has no limit with the unlimited shelf gift, and retries what did not fit", async () => {
		await fillShelf(FREE_SHELF_LIMIT);
		const entries = await lookups.addCatalogGames(3);
		const full = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom(entries))
		);
		assert.equal(full.counts.limit_reached, 3);
		await PremiumGrant.create({
			userId: owner.user.id,
			feature: "game-shelf.unlimited",
			expiresAt: null
		});

		const retried = await postAction(
			owner.authorization,
			`${full.id}/retry`
		);
		await whenLibraryImportsIdle();

		assert.equal(retried.status, 202);
		const latest = await latestImport(owner.authorization);
		assert.equal(latest.import.counts.added, 3);
		assert.deepEqual(latest.shelf, {
			used: FREE_SHELF_LIMIT + 3,
			limit: null
		});
	});

	void it("never exceeds the limit when the user adds games by hand meanwhile", async () => {
		await fillShelf(FREE_SHELF_LIMIT - 3);
		const entries = await lookups.addCatalogGames(3);
		const platform = await createPlatform();
		const games = await Promise.all([createGame(), createGame()]);

		await Promise.all([
			upload(owner.authorization, csvOf(rowsFrom(entries))),
			...games.map(game =>
				api()
					.post("/users/me/game-shelf")
					.set("Authorization", owner.authorization)
					.send({ gameId: game.id, platformId: platform.id })
			)
		]);
		await whenLibraryImportsIdle();

		assert.equal((await shelfOf()).length, FREE_SHELF_LIMIT);
	});
});

void describe("processing", () => {
	void it("continues after a restart in the middle without repeating games", async () => {
		const entries = await lookups.addCatalogGames(4);
		const finished = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom(entries))
		);
		const lastRows = await LibraryImportRow.findAll({
			where: { importId: finished.id, position: [3, 4] }
		});
		await GameShelf.destroy({
			where: { id: lastRows.map(row => row.gameShelfId!) }
		});
		await LibraryImportRow.update(
			{ result: "pending", gameId: null },
			{ where: { id: lastRows.map(row => row.id) } }
		);
		await LibraryImport.update(
			{ status: "running", completedAt: null },
			{ where: { id: finished.id } }
		);

		startLibraryImportQueue();
		await whenLibraryImportsIdle();

		const { import: resumed } = await latestImport(owner.authorization);
		assert.equal(resumed.status, "completed");
		assert.equal(resumed.counts.added, 4);
		assert.deepEqual(
			(await shelfOf()).map(({ gameId }) => gameId),
			entries.map(({ game }) => game.id)
		);
	});

	void it("stops in the middle on shutdown and the next start finishes the rest", async () => {
		const entries = await lookups.addCatalogGames(2);
		const { catalog } = lookups;
		const rows = [
			...rowsFrom([entries[0]!]),
			...Array.from({ length: 60 }, (_, index): [string, string] => [
				"Unknown",
				String(50_000 + index)
			]),
			...rowsFrom([entries[1]!])
		];
		const { libraryImport } = await createLibraryImport({
			user: owner.user,
			type: "library",
			isPublic: true,
			rows: rows.map(([title, steamId]) => ({
				title,
				steamId,
				result: "pending",
				reason: null
			}))
		});
		const shutdown = new AbortController();
		lookups = fakeLookups({
			findGamesInCatalog: () => Promise.resolve(catalog),
			findGamesOnline: () => {
				shutdown.abort();
				return Promise.resolve({ matches: new Map(), rawgLookups: 0 });
			}
		});
		const claimed = await claimNextImport();
		assert.equal(claimed?.id, libraryImport.id);

		await processLibraryImport(claimed, shutdown.signal);
		const interrupted = (await latestImport(owner.authorization)).import;
		startLibraryImportQueue();
		await whenLibraryImportsIdle();

		assert.equal(interrupted.status, "running");
		assert.equal(interrupted.processedRows, 26);
		const finished = (await latestImport(owner.authorization)).import;
		assert.equal(finished.status, "completed");
		assert.equal(finished.processedRows, 62);
		assert.deepEqual(
			(await shelfOf()).map(({ gameId }) => gameId),
			entries.map(({ game }) => game.id)
		);
	});

	void it("processes the queued imports by order of arrival", async () => {
		const others = await Promise.all([
			createUserWithSession(),
			createUserWithSession()
		]);
		const gate = Promise.withResolvers<null>();
		const order: string[] = [];
		lookups = fakeLookups({
			findGamesInCatalog: async queries => {
				order.push(queries[0]!.title);
				await gate.promise;
				return new Map();
			}
		});
		await upload(owner.authorization, csvOf([["first", 1]])).expect(201);
		await upload(others[0].authorization, csvOf([["second", 1]])).expect(
			201
		);
		await upload(others[1].authorization, csvOf([["third", 1]])).expect(
			201
		);
		assert.equal(
			(await latestImport(others[1].authorization)).import.status,
			"queued"
		);
		gate.resolve(null);
		await whenLibraryImportsIdle();

		assert.deepEqual(order, ["first", "second", "third"]);
	});

	void it("keeps what it did when something unexpected fails, goes on with the queue and can be retried", async () => {
		const other = await createUserWithSession();
		const entries = await lookups.addCatalogGames(1);
		const { catalog } = lookups;
		let shouldFail = true;
		lookups = fakeLookups({
			findGamesInCatalog: queries =>
				Promise.resolve(
					new Map(
						queries.map(({ steamId }) => [
							steamId,
							catalog.get(steamId) ?? { status: "not_found" }
						])
					)
				),
			findGamesOnline: queries =>
				shouldFail && queries.some(({ steamId }) => steamId === "77025")
					? Promise.reject(new Error("unexpected"))
					: Promise.resolve({ matches: new Map(), rawgLookups: 0 })
		});
		const file = csvOf([
			...rowsFrom(entries),
			...Array.from({ length: 26 }, (_, index): [string, number] => [
				"Unknown",
				77_000 + index
			])
		]);

		await upload(owner.authorization, file).expect(201);
		await upload(other.authorization, csvOf([["Other", 5]])).expect(201);
		await whenLibraryImportsIdle();

		const failed = (await latestImport(owner.authorization)).import;
		assert.equal(failed.status, "failed");
		assert.equal(failed.counts.added, 1);
		assert.equal(failed.counts.pending, 1);
		assert.equal(
			(await latestImport(other.authorization)).import.status,
			"completed"
		);

		shouldFail = false;
		await postAction(owner.authorization, `${failed.id}/retry`).expect(202);
		await whenLibraryImportsIdle();
		const retried = (await latestImport(owner.authorization)).import;
		assert.equal(retried.status, "completed");
		assert.equal(retried.counts.pending, 0);
		assert.equal((await shelfOf()).length, 1);
	});

	void it("finishes with every source down and recovers the rows with a retry", async () => {
		const game = await createGame();
		lookups.online.set("1", { status: "unavailable" });
		lookups.online.set("2", { status: "unavailable" });
		const finished = await importAndWait(
			owner.authorization,
			csvOf([
				["One", 1],
				["Two", 2]
			])
		);
		assert.equal(finished.status, "completed");
		assert.equal(finished.counts.source_unavailable, 2);

		lookups.online.set("1", {
			status: "found",
			gameId: game.id,
			created: true
		});
		await postAction(owner.authorization, `${finished.id}/retry`);
		await whenLibraryImportsIdle();

		const retried = (await latestImport(owner.authorization)).import;
		assert.equal(retried.counts.added, 1);
		assert.equal(retried.counts.source_unavailable, 1);
	});

	void it("requests external data only when it created catalog games, and ignores its failure", async () => {
		const game = await createGame();
		const [known] = await lookups.addCatalogGames(1);
		await importAndWait(owner.authorization, csvOf(rowsFrom([known!])));
		assert.equal(lookups.populationRequests.length, 0);

		let requests = 0;
		lookups = fakeLookups({
			requestExternalDataPopulation: () => {
				requests++;
				return Promise.reject(new Error("no sources"));
			}
		});
		lookups.online.set("1", {
			status: "found",
			gameId: game.id,
			created: true
		});
		const finished = await importAndWait(
			owner.authorization,
			csvOf([["New", 1]])
		);

		assert.equal(requests, 1);
		assert.equal(finished.status, "completed");
		assert.equal(finished.hasNewCatalogGames, true);
	});

	void it("never searches more than 200 titles in RAWG, retries included", async () => {
		let rawgLookups = 0;
		const withoutRawg: number[] = [];
		lookups = fakeLookups({
			findGamesOnline: (queries, { allowRawg }) => {
				assert.ok(queries.length <= 25);
				const used = allowRawg ? Math.min(queries.length, 9) : 0;
				rawgLookups += used;
				if (!allowRawg) withoutRawg.push(queries.length);
				return Promise.resolve({
					matches: new Map(
						queries.map(({ steamId }) => [
							steamId,
							{ status: "not_found" } satisfies LibraryGameMatch
						])
					),
					rawgLookups: used
				});
			}
		});
		const finished = await importAndWait(
			owner.authorization,
			csvOf(
				Array.from({ length: 400 }, (_, index) => ["Game", index + 1])
			)
		);
		assert.ok(rawgLookups > 100 && rawgLookups < 200);

		await postAction(owner.authorization, `${finished.id}/retry`);
		await whenLibraryImportsIdle();

		assert.equal(rawgLookups, 200);
		assert.ok(withoutRawg.length > 0);
		assert.equal(
			(await LibraryImport.findByPk(finished.id))?.rawgLookups,
			200
		);
	});

	void it("treats a matched game that was deleted meanwhile as not found", async () => {
		lookups.catalog.set("1", {
			status: "found",
			gameId: randomUUID(),
			created: false
		});
		const finished = await importAndWait(
			owner.authorization,
			csvOf([["Gone", 1]])
		);
		assert.equal(finished.counts.not_found, 1);
	});

	void it("stops quietly when the account is deleted during the import", async () => {
		const gate = Promise.withResolvers<null>();
		const started = Promise.withResolvers<null>();
		const game = await createGame();
		lookups = fakeLookups({
			findGamesInCatalog: async () => {
				started.resolve(null);
				await gate.promise;
				return new Map([
					["1", { status: "found", gameId: game.id, created: false }]
				]);
			}
		});
		await upload(owner.authorization, csvOf([["Portal", 1]])).expect(201);
		await started.promise;
		await owner.user.destroy();
		gate.resolve(null);
		await whenLibraryImportsIdle();

		assert.equal((await shelfOf()).length, 0);
		assert.equal(
			await LibraryImport.count({ where: { userId: owner.user.id } }),
			0
		);
	});

	void it("imports 5000 games in a reasonable time", async () => {
		await PremiumGrant.create({
			userId: owner.user.id,
			feature: "game-shelf.unlimited",
			expiresAt: null
		});
		const games = await Game.bulkCreate(
			Array.from({ length: LARGE_IMPORT_ROWS }, (_, index) => ({
				title: `Large ${index}`,
				code: `large-import-${index}`
			}))
		);
		games.forEach((game, index) =>
			lookups.catalog.set(String(index + 1), {
				status: "found",
				gameId: game.id,
				created: false
			})
		);

		const startedAt = Date.now();
		const finished = await importAndWait(
			owner.authorization,
			csvOf(games.map(({ title }, index) => [title, index + 1]))
		);
		const importedInMs = Date.now() - startedAt;
		const undone = await postAction(
			owner.authorization,
			`${finished.id}/undo`
		);

		assert.equal(finished.counts.added, LARGE_IMPORT_ROWS);
		assert.ok(importedInMs < LARGE_IMPORT_MAX_MS, `${importedInMs} ms`);
		assert.equal(undone.body.data.removed, LARGE_IMPORT_ROWS);
	});
});

void describe("retry quota", () => {
	function retry(importId: string) {
		return retryLibraryImport(owner.user, importId, true);
	}

	function hasCode(code: string) {
		return (error: unknown) => {
			assert.ok(error instanceof ServiceError);
			assert.equal(error.code, code);
			return true;
		};
	}

	async function consumedRetries() {
		const usage = await libraryImportRetryLimiter.get(
			`user:${owner.user.id}`
		);
		return usage?.consumedPoints ?? 0;
	}

	async function finishQueuedImport(id: string) {
		await LibraryImport.update({ status: "failed" }, { where: { id } });
	}

	void it("allows five retries and rejects the sixth without touching the import", async () => {
		const { id } = await importAndWait(
			owner.authorization,
			csvOf([["Unknown", 1]])
		);
		for (let times = 0; times < 5; times++) {
			await retry(id);
			await finishQueuedImport(id);
		}

		await assert.rejects(retry(id), (error: unknown) => {
			hasCode("LIBRARY_IMPORT_RETRY_LIMIT_REACHED")(error);
			const { retryAt } = (error as ServiceError).serviceError;
			assert.ok(Date.parse(retryAt ?? "") > Date.now());
			return true;
		});
		assert.equal((await LibraryImport.findByPk(id))?.status, "failed");
	});

	void it("spends one retry on a double click", async () => {
		const { id } = await importAndWait(
			owner.authorization,
			csvOf([["Unknown", 1]])
		);
		const outcomes = await Promise.allSettled([
			retry(id),
			retry(id),
			retry(id)
		]);
		assert.equal(
			outcomes.filter(({ status }) => status === "fulfilled").length,
			1
		);
		assert.equal(await consumedRetries(), 1);
		wakeLibraryImportQueue();
	});

	void it("spends nothing when nothing is queued again", async () => {
		const [added] = await lookups.addCatalogGames(1);
		const complete = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom([added!]))
		);
		await retry(complete.id);
		assert.equal(await consumedRetries(), 0);

		const old = await importAndWait(
			owner.authorization,
			csvOf([["Unknown", 1]])
		);
		await LibraryImport.create({ userId: owner.user.id, totalRows: 0 });
		await assert.rejects(
			retry(old.id),
			hasCode("LIBRARY_IMPORT_ALREADY_ACTIVE")
		);
		assert.equal(await consumedRetries(), 0);
		wakeLibraryImportQueue();
	});
});

void describe("resolving a row", () => {
	async function importUnresolved() {
		const candidates = await Promise.all([createGame(), createGame()]);
		const inactive = await createGame({ isActive: false });
		lookups.catalog.set("1", {
			status: "ambiguous",
			candidateIds: [
				candidates[1].id,
				inactive.id,
				candidates[0].id,
				randomUUID()
			]
		});
		const finished = await importAndWait(
			owner.authorization,
			csvOf([
				["Ambiguous", 1],
				["Zyxwvut Quest", 2]
			])
		);
		const { rows } = await importRows(owner.authorization, finished.id);
		return { finished, candidates, ambiguous: rows[0]!, missing: rows[1]! };
	}

	function candidatesOf(path: string) {
		return api()
			.get(`${IMPORTS_PATH}/${path}/candidates`)
			.set("Authorization", owner.authorization);
	}

	void it("offers the candidates, or the catalog games with the same title", async () => {
		const { finished, candidates, ambiguous, missing } =
			await importUnresolved();
		const similar = await createGame({ title: "Zyxwvut Quest II" });

		const forAmbiguous = await candidatesOf(
			`${finished.id}/rows/${ambiguous.id}`
		);
		const forMissing = await candidatesOf(
			`${finished.id}/rows/${missing.id}`
		);

		assert.deepEqual(
			forAmbiguous.body.data.games.map((game: { id: string }) => game.id),
			[candidates[1].id, candidates[0].id]
		);
		assert.deepEqual(Object.keys(forAmbiguous.body.data.games[0]).sort(), [
			"backgroundUrl",
			"code",
			"coverUrl",
			"id",
			"releaseAt",
			"title"
		]);
		assert.deepEqual(
			forMissing.body.data.games.map((game: { id: string }) => game.id),
			[similar.id]
		);
	});

	void it("adds the chosen game once even with a double click", async () => {
		const { finished, candidates, ambiguous } = await importUnresolved();
		const path = `${finished.id}/rows/${ambiguous.id}/resolve`;

		const responses = await Promise.all(
			candidates.map(({ id }) =>
				postAction(owner.authorization, path, { gameId: id })
			)
		);

		assert.deepEqual(
			responses.map(({ status }) => status).sort(),
			[200, 409]
		);
		const winner = responses.find(({ status }) => status === 200)!;
		const loser = responses.find(({ status }) => status === 409)!;
		assert.equal(errorCode(loser), "LIBRARY_IMPORT_ROW_ALREADY_RESOLVED");
		assert.equal(winner.body.data.row.result, "added");
		assert.equal(winner.body.data.import.counts.added, 1);
		const [entry, ...rest] = await shelfOf();
		assert.equal(rest.length, 0);
		assert.equal(winner.body.data.row.game.id, entry!.gameId);
	});

	void it("does not add over the limit, nor a game that is already there, nor one that does not exist", async () => {
		const { finished, candidates, ambiguous, missing } =
			await importUnresolved();
		await createShelfEntries(
			owner.user.id,
			candidates[0].id,
			steam.id,
			FREE_SHELF_LIMIT
		);
		const resolve = (rowId: string, gameId: string) =>
			postAction(
				owner.authorization,
				`${finished.id}/rows/${rowId}/resolve`,
				{ gameId }
			);

		const unknown = await resolve(ambiguous.id, randomUUID());
		const full = await resolve(ambiguous.id, candidates[1].id);
		const owned = await resolve(missing.id, candidates[0].id);

		assert.equal(unknown.status, 404);
		assert.equal(errorCode(unknown), "GAME_NOT_FOUND");
		assert.equal(full.status, 402);
		assert.equal(errorCode(full), "GAME_SHELF_LIMIT_REACHED");
		assert.equal(owned.body.data.row.result, "already_owned");
		const { rows } = await importRows(owner.authorization, finished.id);
		assert.deepEqual(resultsOf(rows), ["ambiguous", "already_owned"]);
	});
});

void describe("undoing an import", () => {
	void it("removes what it added, also by hand, and keeps what the user edited or already had", async () => {
		const [untouched, edited, removed, owned] =
			await lookups.addCatalogGames(4);
		const chosen = await createGame();
		await createShelfEntries(owner.user.id, owned!.game.id, steam.id, 1);
		const finished = await importAndWait(
			owner.authorization,
			csvOf([
				...rowsFrom([untouched!, edited!, removed!, owned!]),
				["By hand", 1]
			])
		);
		const { rows } = await importRows(owner.authorization, finished.id);
		await postAction(
			owner.authorization,
			`${finished.id}/rows/${rows[4]!.id}/resolve`,
			{ gameId: chosen.id }
		).expect(200);
		const shelf = await shelfOf();
		const entryOf = (gameId: string) =>
			shelf.find(entry => entry.gameId === gameId)!.id;
		await api()
			.patch(`/users/me/game-shelf/${entryOf(edited!.game.id)}`)
			.set("Authorization", owner.authorization)
			.send({ notes: "Gift from Ana" })
			.expect(200);
		await api()
			.delete(`/users/me/game-shelf/${entryOf(removed!.game.id)}`)
			.set("Authorization", owner.authorization)
			.expect(204);

		const response = await postAction(
			owner.authorization,
			`${finished.id}/undo`
		);

		assert.equal(response.status, 200);
		assert.equal(response.body.data.removed, 2);
		assert.equal(response.body.data.kept, 1);
		assert.equal(response.body.data.import.status, "undone");
		assert.deepEqual(
			(await shelfOf()).map(({ gameId }) => gameId).sort(),
			[edited!.game.id, owned!.game.id].sort()
		);
		const log = await importRows(owner.authorization, finished.id);
		assert.deepEqual(resultsOf(log.rows), [
			"undone",
			"added",
			"undone",
			"already_owned",
			"undone"
		]);
		for (const action of ["undo", "retry", `rows/${rows[4]!.id}/resolve`]) {
			const again = await postAction(
				owner.authorization,
				`${finished.id}/${action}`,
				{ gameId: chosen.id }
			);
			assert.equal(again.status, 409);
			assert.equal(errorCode(again), "LIBRARY_IMPORT_ALREADY_UNDONE");
		}
	});

	void it("stays coherent when undo, retry and resolve arrive together", async () => {
		const chosen = await createGame();
		const [added] = await lookups.addCatalogGames(1);
		const finished = await importAndWait(
			owner.authorization,
			csvOf([...rowsFrom([added!]), ["Unknown", 1]])
		);
		const { rows } = await importRows(owner.authorization, finished.id);

		const responses = await Promise.all([
			postAction(owner.authorization, `${finished.id}/undo`),
			postAction(owner.authorization, `${finished.id}/retry`),
			postAction(
				owner.authorization,
				`${finished.id}/rows/${rows[1]!.id}/resolve`,
				{ gameId: chosen.id }
			),
			postAction(owner.authorization, `${finished.id}/undo`)
		]);
		await whenLibraryImportsIdle();

		assert.ok(
			responses.every(({ status }) => [200, 202, 409].includes(status))
		);
		const { import: latest } = await latestImport(owner.authorization);
		assert.ok(["completed", "undone"].includes(latest.status));
		assert.equal(latest.counts.pending, 0);
		assert.equal((await shelfOf()).length, latest.counts.added);
		if (latest.status === "undone") assert.equal(latest.counts.added, 0);
	});

	void it("cannot retry an old import while a newer one is active", async () => {
		const old = await importAndWait(
			owner.authorization,
			csvOf([["Unknown", 1]])
		);
		await LibraryImport.create({
			userId: owner.user.id,
			totalRows: 0,
			status: "queued"
		});

		const response = await postAction(
			owner.authorization,
			`${old.id}/retry`
		);
		wakeLibraryImportQueue();

		assert.equal(response.status, 409);
		assert.equal(errorCode(response), "LIBRARY_IMPORT_ALREADY_ACTIVE");
		assert.equal(
			(await LibraryImport.findByPk(old.id))?.status,
			"completed"
		);
	});

	void it("leaves a finished import as it is when there is nothing to retry", async () => {
		const [added] = await lookups.addCatalogGames(1);
		const finished = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom([added!]))
		);
		const response = await postAction(
			owner.authorization,
			`${finished.id}/retry`
		);
		assert.equal(response.status, 202);
		assert.equal(response.body.data.import.status, "completed");
	});
});

void describe("suggestions and log", () => {
	void it("suggests the best ratios first and skips games in My Games", async () => {
		const entries = await lookups.addCatalogGames(4);
		const [short, long, played, unrated] = entries.map(({ game }) => game);
		for (const [game, score, duration] of [
			[long!, 90, 45],
			[short!, 80, 4],
			[played!, 100, 1]
		] as const) {
			await createGameScore(game.id, "metacritic", score);
			await createGameTime(game.id, "hltb", duration);
		}
		await createGameScore(unrated!.id, "metacritic", 99);
		await createBacklog(owner.user.id, played!.id, steam.id);
		const finished = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom(entries))
		);

		const response = await api()
			.get(`${IMPORTS_PATH}/${finished.id}/suggestions`)
			.set("Authorization", owner.authorization)
			.expect(200);

		assert.deepEqual(
			response.body.data.games.map(
				({ id, ratio }: { id: string; ratio: number }) => [id, ratio]
			),
			[
				[short!.id, 20],
				[long!.id, 2]
			]
		);
	});

	void it("downloads the whole log as CSV without formulas", async () => {
		const [added] = await lookups.addCatalogGames(1);
		const finished = await importAndWait(
			owner.authorization,
			csvOf([...rowsFrom([added!]), ["=HYPERLINK(1)", 7]])
		);
		const response = await api()
			.get(`${IMPORTS_PATH}/${finished.id}/rows/export`)
			.set("Authorization", owner.authorization)
			.set("Accept", "text/csv")
			.expect(200);

		assert.match(
			String(response.headers["content-disposition"]),
			/completr-library-import-\d{4}-\d{2}-\d{2}\.csv/
		);
		assert.deepEqual(response.text.trim().split("\r\n").slice(1), [
			`1,Game ${added!.steamId},${added!.steamId},added,,${added!.game.title}`,
			"2,'=HYPERLINK(1),7,not_found,,"
		]);
	});

	void it("answers 404 for the import and the rows of another user", async () => {
		const finished = await importAndWait(
			owner.authorization,
			csvOf([["Unknown", 1]])
		);
		const { rows } = await importRows(owner.authorization, finished.id);
		const stranger = await createUserWithSession();
		const ownImport = await importAndWait(
			stranger.authorization,
			csvOf([["Unknown", 1]])
		);
		const game = await createGame();
		const row = `rows/${rows[0]!.id}`;

		for (const path of [
			"rows",
			"rows/export",
			"suggestions",
			`${row}/candidates`
		]) {
			const response = await api()
				.get(`${IMPORTS_PATH}/${finished.id}/${path}`)
				.set("Authorization", stranger.authorization);
			assert.equal(response.status, 404, path);
			assert.equal(errorCode(response), "LIBRARY_IMPORT_NOT_FOUND");
		}
		for (const path of ["retry", "undo", `${row}/resolve`]) {
			const response = await postAction(
				stranger.authorization,
				`${finished.id}/${path}`,
				{ gameId: game.id }
			);
			assert.equal(response.status, 404, path);
		}
		const mixed = await postAction(
			stranger.authorization,
			`${ownImport.id}/${row}/resolve`,
			{ gameId: game.id }
		);
		assert.equal(errorCode(mixed), "LIBRARY_IMPORT_ROW_NOT_FOUND");
	});

	void it("keeps the log when the game leaves the catalog", async () => {
		const [added] = await lookups.addCatalogGames(1);
		const finished = await importAndWait(
			owner.authorization,
			csvOf(rowsFrom([added!]))
		);
		await GameShelf.destroy({ where: { gameId: added!.game.id } });
		await added!.game.destroy();

		const { rows } = await importRows(owner.authorization, finished.id);
		assert.equal(rows.length, 1);
		assert.equal(rows[0]?.game, null);
	});
});
