import assert from "node:assert/strict";
import { after, afterEach, beforeEach, describe, it } from "node:test";

import { Activity } from "../../src/activity/activity.model";
import { GameShelf } from "../../src/game-shelf/game-shelf.model";
import { LibraryImport } from "../../src/library-imports/library-import.model";
import { registerLibraryImportDependencies } from "../../src/library-imports/services/library-import-processor.service";
import { whenLibraryImportsIdle } from "../../src/library-imports/services/library-import-queue.service";
import { type Platform } from "../../src/platforms/platform.model";
import { PremiumGrant } from "../../src/premium-access/premium-grant.model";
import { Wishlist } from "../../src/wishlist/wishlist.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { createGame, createWishlistEntries } from "../helpers/factories.helper";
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
	upload,
	wishlistCsvOf
} from "./library-imports.helper";

const FREE_WISHLIST_LIMIT = 20;
const WISHLIST = { type: "wishlist" };

let steam: Platform;
let lookups: ReturnType<typeof fakeLookups>;
let owner: Account;

useTestDatabase(async () => {
	steam = await createSteamPlatform();
});

beforeEach(async () => {
	lookups = fakeLookups();
	owner = await createUserWithSession();
});

afterEach(async () => {
	await whenLibraryImportsIdle();
});

after(() => registerLibraryImportDependencies({}));

function wishlistOf(userId = owner.user.id) {
	return Wishlist.findAll({
		where: { userId },
		order: [
			["position", "ASC"],
			["id", "ASC"]
		]
	});
}

async function wantedGameIds() {
	return (await wishlistOf()).map(({ gameId }) => gameId);
}

async function assertPositionsAreConsecutive() {
	const positions = (await wishlistOf()).map(({ position }) => position);
	assert.deepEqual(
		positions,
		positions.map((_, index) => index + 1)
	);
}

function errorCode(response: { body: unknown }) {
	return (response.body as { type: string }).type;
}

function rowsFrom(entries: { steamId: string }[]): [string, string][] {
	return entries.map(({ steamId }) => [`Game ${steamId}`, steamId]);
}

function addByHand(gameId: string) {
	return api()
		.post("/users/me/wishlist")
		.set("Authorization", owner.authorization)
		.send({ gameId });
}

function reorder(gameIds: string[]) {
	return api()
		.put("/users/me/wishlist")
		.set("Authorization", owner.authorization)
		.send({ gameIds });
}

function removeByHand(gameId: string) {
	return api()
		.delete(`/users/me/wishlist/${gameId}`)
		.set("Authorization", owner.authorization);
}

function importWishlist(rows: [string, string | number][]) {
	return importAndWait(owner.authorization, wishlistCsvOf(rows), WISHLIST);
}

void describe("importing a wishlist", () => {
	void it("adds the games after the ones already there, in the order of the file", async () => {
		const wanted = await createGame();
		await createWishlistEntries(owner.user.id, [wanted.id]);
		const entries = await lookups.addCatalogGames(3);
		lookups.catalog.set("7000", {
			status: "found",
			gameId: wanted.id,
			created: false
		});

		const finished = await importWishlist([
			...rowsFrom([entries[2]!, entries[0]!]),
			["Already wanted", 7000],
			...rowsFrom([entries[1]!])
		]);

		assert.equal(finished.type, "wishlist");
		assert.equal(finished.status, "completed");
		assert.equal(finished.counts.added, 3);
		assert.equal(finished.counts.already_owned, 1);
		const wishlist = await wishlistOf();
		assert.deepEqual(
			wishlist.map(({ gameId, platformId }) => [gameId, platformId]),
			[
				[wanted.id, null],
				[entries[2]!.game.id, steam.id],
				[entries[0]!.game.id, steam.id],
				[entries[1]!.game.id, steam.id]
			]
		);
		await assertPositionsAreConsecutive();
		assert.equal(
			await GameShelf.count({ where: { userId: owner.user.id } }),
			0
		);
		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			0
		);
	});

	void it("adds a game once when two rows are the same game", async () => {
		const [entry] = await lookups.addCatalogGames(1);
		lookups.catalog.set("7001", {
			status: "found",
			gameId: entry!.game.id,
			created: false
		});

		const finished = await importWishlist([
			["Game", entry!.steamId],
			["Same game", 7001]
		]);

		assert.equal(finished.counts.added, 1);
		assert.equal(finished.counts.already_owned, 1);
		assert.equal((await wishlistOf()).length, 1);
	});

	void it("changes nothing when the same file is uploaded again", async () => {
		const entries = await lookups.addCatalogGames(3);
		await importWishlist(rowsFrom(entries));
		const before = await wantedGameIds();

		const again = await importWishlist(rowsFrom(entries));

		assert.equal(again.counts.added, 0);
		assert.equal(again.counts.already_owned, 3);
		assert.deepEqual(await wantedGameIds(), before);
	});

	void it("rejects a file of the other type before importing", async () => {
		const [entry] = await lookups.addCatalogGames(1);
		const rows = rowsFrom([entry!]);

		const libraryAsWishlist = await upload(
			owner.authorization,
			csvOf(rows),
			WISHLIST
		);
		const wishlistAsLibrary = await upload(
			owner.authorization,
			wishlistCsvOf(rows)
		);
		const unknownType = await upload(owner.authorization, csvOf(rows), {
			type: "followed"
		});

		for (const response of [libraryAsWishlist, wishlistAsLibrary]) {
			assert.equal(response.status, 400);
			assert.equal(errorCode(response), "LIBRARY_IMPORT_TYPE_MISMATCH");
		}
		assert.equal(unknownType.status, 422);
		assert.equal(
			await LibraryImport.count({ where: { userId: owner.user.id } }),
			0
		);
	});

	void it("lets only one import win when both types are uploaded at once", async () => {
		const entries = await lookups.addCatalogGames(1);
		const rows = rowsFrom(entries);

		const responses = await Promise.all([
			upload(owner.authorization, csvOf(rows)),
			upload(owner.authorization, wishlistCsvOf(rows), WISHLIST)
		]);

		assert.deepEqual(
			responses.map(({ status }) => status).sort(),
			[201, 409]
		);
	});
});

void describe("Want to Get limit", () => {
	void it("stops in the middle of the file at 20 games and retries after making room", async () => {
		const wanted = await createGame();
		await addByHand(wanted.id).expect(201);
		const entries = await lookups.addCatalogGames(FREE_WISHLIST_LIMIT + 2);

		const full = await importWishlist(rowsFrom(entries));

		const { rows } = await importRows(owner.authorization, full.id);
		assert.deepEqual(resultsOf(rows), [
			...Array<string>(FREE_WISHLIST_LIMIT - 1).fill("added"),
			"limit_reached",
			"limit_reached",
			"limit_reached"
		]);
		assert.deepEqual((await latestImport(owner.authorization)).wishlist, {
			used: FREE_WISHLIST_LIMIT,
			limit: FREE_WISHLIST_LIMIT
		});

		await removeByHand(wanted.id).expect(204);
		await postAction(owner.authorization, `${full.id}/retry`).expect(202);
		await whenLibraryImportsIdle();

		const { import: retried } = await latestImport(owner.authorization);
		assert.equal(retried.counts.added, FREE_WISHLIST_LIMIT);
		assert.equal(retried.counts.limit_reached, 2);
		assert.deepEqual(
			await wantedGameIds(),
			entries.slice(0, FREE_WISHLIST_LIMIT).map(({ game }) => game.id)
		);
		await assertPositionsAreConsecutive();
	});

	void it("does not ask external sources when the list is already full", async () => {
		const entries = await lookups.addCatalogGames(FREE_WISHLIST_LIMIT);
		await importWishlist(rowsFrom(entries));

		const finished = await importWishlist([["Unknown", 60_000]]);

		assert.equal(finished.counts.limit_reached, 1);
		assert.equal(lookups.onlineCalls.length, 0);
	});

	void it("has no limit with the unlimited wishlist gift", async () => {
		await PremiumGrant.create({
			userId: owner.user.id,
			feature: "wishlist.unlimited",
			expiresAt: null
		});
		const entries = await lookups.addCatalogGames(FREE_WISHLIST_LIMIT + 5);

		const finished = await importWishlist(rowsFrom(entries));

		assert.equal(finished.counts.added, FREE_WISHLIST_LIMIT + 5);
		assert.equal(
			(await latestImport(owner.authorization)).wishlist.limit,
			null
		);
	});

	void it("never exceeds the limit nor repeats positions when the user adds games meanwhile", async () => {
		const entries = await lookups.addCatalogGames(FREE_WISHLIST_LIMIT);
		const games = await Promise.all([createGame(), createGame()]);

		await Promise.all([
			upload(
				owner.authorization,
				wishlistCsvOf(rowsFrom(entries)),
				WISHLIST
			),
			...games.map(({ id }) => addByHand(id))
		]);
		await whenLibraryImportsIdle();

		assert.equal((await wishlistOf()).length, FREE_WISHLIST_LIMIT);
		await assertPositionsAreConsecutive();
	});
});

void describe("after a wishlist import", () => {
	void it("adds the chosen game once and rejects it when the list is full", async () => {
		const chosen = await createGame();
		const finished = await importWishlist([
			["Unknown", 1],
			["Other", 2]
		]);
		const { rows } = await importRows(owner.authorization, finished.id);
		const resolve = (rowId: string, gameId: string) =>
			postAction(
				owner.authorization,
				`${finished.id}/rows/${rowId}/resolve`,
				{ gameId }
			);

		const responses = await Promise.all([
			resolve(rows[0]!.id, chosen.id),
			resolve(rows[0]!.id, chosen.id)
		]);

		assert.deepEqual(
			responses.map(({ status }) => status).sort(),
			[200, 409]
		);
		assert.deepEqual(await wantedGameIds(), [chosen.id]);

		const others = await Promise.all(
			Array.from({ length: FREE_WISHLIST_LIMIT - 1 }, () => createGame())
		);
		await reorder([chosen.id, ...others.map(({ id }) => id)]).expect(200);
		const rejected = await resolve(rows[1]!.id, (await createGame()).id);

		assert.equal(errorCode(rejected), "WISHLIST_LIMIT_REACHED");
		assert.equal((await wishlistOf()).length, FREE_WISHLIST_LIMIT);
	});

	void it("undoes only what it added, even after reordering the list", async () => {
		const wanted = await createGame();
		await addByHand(wanted.id).expect(201);
		const [first, second, readded] = await lookups.addCatalogGames(3);
		const finished = await importWishlist(
			rowsFrom([first!, second!, readded!])
		);
		await removeByHand(readded!.game.id).expect(204);
		await addByHand(readded!.game.id).expect(201);
		await reorder([
			second!.game.id,
			readded!.game.id,
			wanted.id,
			first!.game.id
		]).expect(200);

		const response = await postAction(
			owner.authorization,
			`${finished.id}/undo`
		);

		assert.equal(response.status, 200);
		assert.equal(response.body.data.removed, 2);
		assert.equal(response.body.data.kept, 0);
		assert.equal(response.body.data.import.status, "undone");
		assert.deepEqual(await wantedGameIds(), [readded!.game.id, wanted.id]);
		await assertPositionsAreConsecutive();
		const again = await postAction(
			owner.authorization,
			`${finished.id}/undo`
		);
		assert.equal(errorCode(again), "LIBRARY_IMPORT_ALREADY_UNDONE");
	});

	void it("has no suggestions, because the user does not own these games", async () => {
		const entries = await lookups.addCatalogGames(1);
		const finished = await importWishlist(rowsFrom(entries));

		const response = await api()
			.get(`${IMPORTS_PATH}/${finished.id}/suggestions`)
			.set("Authorization", owner.authorization)
			.expect(200);

		assert.deepEqual(response.body.data.games, []);
	});
});
