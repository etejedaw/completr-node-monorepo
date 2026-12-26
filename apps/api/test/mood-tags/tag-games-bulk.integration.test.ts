import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { BULK_MAX_IDS } from "../../src/common/constants/bulk.constants";
import { UserGameTag } from "../../src/mood-tags/user-game-tag.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createBacklog,
	createGame,
	createGameTags,
	createPlatform,
	createShelfEntries
} from "../helpers/factories.helper";

const MAX_TAGS_PER_GAME = 10;

useTestDatabase();

function addGames(account: Account, tag: string, gameIds: unknown) {
	return api()
		.post(`/users/me/mood-tags/${encodeURIComponent(tag)}/games`)
		.set("Authorization", account.authorization)
		.send({ gameIds });
}

async function createTag(account: Account, tag: string) {
	await api()
		.post("/users/me/mood-tags")
		.set("Authorization", account.authorization)
		.send({ tag })
		.expect(201);
}

async function createLibraryGames(account: Account, count: number) {
	const platform = await createPlatform();
	const games = await Promise.all(
		Array.from({ length: count }, () => createGame())
	);
	for (const game of games)
		await createBacklog(account.user.id, game.id, platform.id);
	return games.map(game => game.id);
}

function countTagged(account: Account, tag: string) {
	return UserGameTag.count({ where: { userId: account.user.id, tag } });
}

void describe("POST /users/me/mood-tags/:tag/games", () => {
	void it("tags games of My Games and My Shelf and reports the new usage", async () => {
		const owner = await createUserWithSession();
		const [played] = await createLibraryGames(owner, 1);
		const owned = await createGame();
		const platform = await createPlatform();
		await createShelfEntries(owner.user.id, owned.id, platform.id, 2);
		await createTag(owner, "cine 🚬🗿");

		const response = await addGames(owner, "Cine 🚬🗿", [played, owned.id]);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data, {
			tag: "cine 🚬🗿",
			code: "cine",
			usageCount: 2,
			added: [played, owned.id],
			alreadyTagged: [],
			skipped: []
		});
	});

	void it("is idempotent and finds the tag by any spelling with the same code", async () => {
		const owner = await createUserWithSession();
		const [tagged, variant] = await createLibraryGames(owner, 2);
		await createTag(owner, "cine 🚬🗿");
		await addGames(owner, "cine 🚬🗿", [variant]).expect(200);

		await addGames(owner, "cine", [tagged]).expect(200);
		const repeated = await addGames(owner, "cine", [tagged, variant]);

		assert.deepEqual(repeated.body.data.added, []);
		assert.deepEqual(repeated.body.data.alreadyTagged, [tagged, variant]);
		assert.equal(repeated.body.data.tag, "cine 🚬🗿");
		assert.equal(await countTagged(owner, "cine 🚬🗿"), 2);
	});

	void it("skips full games and games outside the library without failing the rest", async () => {
		const owner = await createUserWithSession("premium");
		const stranger = await createUserWithSession();
		const [free, full] = await createLibraryGames(owner, 2);
		const [foreign] = await createLibraryGames(stranger, 1);
		const unknown = randomUUID();
		await createTag(owner, "cozy");
		await createGameTags(
			owner.user.id,
			full!,
			Array.from({ length: MAX_TAGS_PER_GAME }, (_, i) => `tag ${i}`)
		);

		const response = await addGames(owner, "cozy", [
			foreign,
			full,
			free,
			unknown
		]);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data.added, [free]);
		assert.deepEqual(response.body.data.skipped, [
			{ id: full, code: "MOOD_TAGS_TOO_MANY" },
			{ id: foreign, code: "MOOD_TAGS_GAME_NOT_IN_LIBRARY" },
			{ id: unknown, code: "MOOD_TAGS_GAME_NOT_IN_LIBRARY" }
		]);
	});

	void it("settles a double click and two tabs into one assignment per game", async () => {
		const owner = await createUserWithSession("premium");
		const gameIds = await createLibraryGames(owner, 3);
		await createTag(owner, "cozy");

		const responses = await Promise.all([
			addGames(owner, "cozy", gameIds),
			addGames(owner, "cozy", gameIds),
			addGames(owner, "cozy", [...gameIds].reverse()),
			api()
				.put(`/users/me/games/${gameIds[0]}/mood-tags`)
				.set("Authorization", owner.authorization)
				.send({ tags: ["cozy", "short"] })
		]);

		assert.ok(responses.every(response => response.status === 200));
		assert.equal(await countTagged(owner, "cozy"), gameIds.length);
	});

	void it("answers 404 MOOD_TAGS_TAG_NOT_FOUND for a tag of nobody or of someone else", async () => {
		const owner = await createUserWithSession();
		const other = await createUserWithSession();
		const [gameId] = await createLibraryGames(owner, 1);
		await createTag(other, "theirs");

		for (const tag of ["ghost", "theirs"]) {
			const response = await addGames(owner, tag, [gameId]);
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "MOOD_TAGS_TAG_NOT_FOUND");
		}
		assert.equal(await countTagged(owner, "theirs"), 0);
	});

	void it("sends a repeated game once and rejects garbage with 422 COMMON_SCHEMA_INVALID", async () => {
		const owner = await createUserWithSession();
		const [gameId] = await createLibraryGames(owner, 1);
		await createTag(owner, "cozy");

		const repeated = await addGames(owner, "cozy", [gameId, gameId]);
		assert.deepEqual(repeated.body.data.added, [gameId]);

		const tooMany = Array.from({ length: BULK_MAX_IDS + 1 }, () =>
			randomUUID()
		);
		for (const gameIds of [[], ["nope"], "all", null, tooMany]) {
			const response = await addGames(owner, "cozy", gameIds);
			assert.equal(response.status, 422);
			assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
		}
	});

	void it("rejects a request without a valid session", async () => {
		const response = await api()
			.post("/users/me/mood-tags/cozy/games")
			.set("Authorization", "Bearer invalid")
			.send({ gameIds: [randomUUID()] });

		assert.equal(response.status, 401);
	});
});
