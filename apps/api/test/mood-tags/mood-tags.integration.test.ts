import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { MoodTagMeta } from "../../src/mood-tags/mood-tag-meta.model";
import { UserGameTag } from "../../src/mood-tags/user-game-tag.model";
import { toTagCode } from "../../src/mood-tags/utils/to-tag-code.util";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { createGame, createGameTags } from "../helpers/factories.helper";

const MY_TAGS_PATH = "/users/me/mood-tags";
const FREE_TAG_LIMIT = 25;
const MAX_TAGS_PER_GAME = 10;

useTestDatabase();

function gameTagsPath(gameId: string) {
	return `/users/me/games/${gameId}/mood-tags`;
}

function replaceGameTags(
	authorization: string,
	gameId: string,
	tags: string[]
) {
	return api()
		.put(gameTagsPath(gameId))
		.set("Authorization", authorization)
		.send({ tags });
}

async function getMyTags(authorization: string) {
	const response = await api()
		.get(MY_TAGS_PATH)
		.set("Authorization", authorization)
		.expect(200);
	return response.body.data.tags as {
		tag: string;
		code: string;
		usageCount: number;
		description: string | null;
		favoriteOrder: number | null;
		icon: string | null;
		color: string | null;
	}[];
}

function seedTagNames(userId: string, count: number) {
	return MoodTagMeta.bulkCreate(
		Array.from({ length: count }, (_, index) => ({
			userId,
			tag: `seeded ${index}`,
			code: `seeded-${index}`
		}))
	);
}

function uniqueTag(label: string) {
	return `${label.slice(0, 8).trim()} ${randomUUID().slice(0, 6)}`;
}

function createTag(authorization: string, tag: string) {
	return api()
		.post(MY_TAGS_PATH)
		.set("Authorization", authorization)
		.send({ tag });
}

async function getOwnTags(authorization: string, names: string[]) {
	const tags = await getMyTags(authorization);
	return tags.filter(entry => names.includes(entry.tag));
}

void describe("PUT /users/me/games/:gameId/mood-tags", () => {
	void it("replaces the tags of a game normalizing and deduplicating them", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();

		const response = await replaceGameTags(owner.authorization, game.id, [
			"  Cozy ",
			"cozy",
			"Rainy   Day",
			"Café"
		]);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data.tags, [
			"cozy",
			"rainy day",
			"cafe"
		]);
		const fetched = await api()
			.get(gameTagsPath(game.id))
			.set("Authorization", owner.authorization);
		assert.equal(fetched.status, 200);
		assert.deepEqual(fetched.body.data.tags, ["cafe", "cozy", "rainy day"]);
	});

	void it("counts how many games use every tag of the user", async () => {
		const owner = await createUserWithSession();
		const [first, second] = await Promise.all([createGame(), createGame()]);
		const cozy = uniqueTag("cozy");
		const short = uniqueTag("short");
		await replaceGameTags(owner.authorization, first.id, [
			cozy,
			short
		]).expect(200);
		await replaceGameTags(owner.authorization, second.id, [cozy]).expect(
			200
		);

		const tags = await getOwnTags(owner.authorization, [cozy, short]);

		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.usageCount]),
			[
				[cozy, 2],
				[short, 1]
			]
		);
	});

	void it("rejects more tags than allowed per game with 422 COMMON_SCHEMA_INVALID", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();

		const response = await replaceGameTags(
			owner.authorization,
			game.id,
			Array.from(
				{ length: MAX_TAGS_PER_GAME + 1 },
				(_, index) => `tag ${index}`
			)
		);

		assert.equal(response.status, 422);
		assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
	});

	void it("rejects a malformed game id with 422 COMMON_SCHEMA_INVALID", async () => {
		const owner = await createUserWithSession();

		const response = await replaceGameTags(
			owner.authorization,
			"not-a-uuid",
			["cozy"]
		);

		assert.equal(response.status, 422);
		assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
	});

	void it("answers 404 MOOD_TAGS_GAME_NOT_FOUND for an unknown game", async () => {
		const owner = await createUserWithSession();

		const response = await replaceGameTags(
			owner.authorization,
			randomUUID(),
			["cozy"]
		);

		assert.equal(response.status, 404);
		assert.equal(response.body.type, "MOOD_TAGS_GAME_NOT_FOUND");
	});

	void it("stops a free user introducing a new tag over the limit with 402 MOOD_TAGS_LIMIT_REACHED", async () => {
		const owner = await createUserWithSession("user");
		await seedTagNames(owner.user.id, FREE_TAG_LIMIT);
		const game = await createGame();

		const response = await replaceGameTags(owner.authorization, game.id, [
			"brand new"
		]);

		assert.equal(response.status, 402);
		assert.equal(response.body.type, "MOOD_TAGS_LIMIT_REACHED");
	});

	void it("lets a free user over the limit assign an existing tag", async () => {
		const owner = await createUserWithSession("user");
		await seedTagNames(owner.user.id, FREE_TAG_LIMIT);
		const game = await createGame();

		const response = await replaceGameTags(owner.authorization, game.id, [
			"seeded 0"
		]);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data.tags, ["seeded 0"]);
	});

	void it("lets a premium user introduce tags over the free limit", async () => {
		const owner = await createUserWithSession("premium");
		await seedTagNames(owner.user.id, FREE_TAG_LIMIT);
		const game = await createGame();

		const response = await replaceGameTags(owner.authorization, game.id, [
			"brand new"
		]);

		assert.equal(response.status, 200);
	});

	void it("rejects an invalid token with 401 AUTH_INVALID_TOKEN", async () => {
		const response = await replaceGameTags(
			"Bearer invalid",
			randomUUID(),
			[]
		);

		assert.equal(response.status, 401);
		assert.equal(response.body.type, "AUTH_INVALID_TOKEN");
	});
});

void describe("POST /users/me/mood-tags", () => {
	void it("creates a tag without games and with a description", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("comfort food");

		const response = await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({
				tag: `  ${tag.toUpperCase()} `,
				description: "  For bad days  "
			});

		assert.equal(response.status, 201);
		assert.deepEqual(response.body.data, {
			tag,
			code: toTagCode(tag),
			description: "For bad days",
			icon: null,
			color: null
		});
		const tags = await getOwnTags(owner.authorization, [tag]);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.usageCount, entry.description]),
			[[tag, 0, "For bad days"]]
		);
	});

	void it("answers 200 and keeps the description unless a new one is written", async () => {
		const owner = await createUserWithSession();
		await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({ tag: "cozy", description: "Original" })
			.expect(201);

		const response = await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({ tag: "Cozy" });
		const rewritten = await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({ tag: "Cozy", description: "Rewritten" });

		assert.equal(response.status, 200);
		assert.equal(response.body.data.description, "Original");
		assert.equal(rewritten.body.data.description, "Rewritten");
	});

	void it("rejects a blank tag with 422 MOOD_TAGS_INVALID_TAG", async () => {
		const owner = await createUserWithSession();

		const response = await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({ tag: "   " });

		assert.equal(response.status, 422);
		assert.equal(response.body.type, "MOOD_TAGS_INVALID_TAG");
	});

	void it("rejects a tag longer than 40 characters with 422 COMMON_SCHEMA_INVALID", async () => {
		const owner = await createUserWithSession();

		const response = await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({ tag: "x".repeat(41) });

		assert.equal(response.status, 422);
		assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
	});

	void it("stops a free user over the limit with 402 MOOD_TAGS_LIMIT_REACHED", async () => {
		const owner = await createUserWithSession("user");
		await seedTagNames(owner.user.id, FREE_TAG_LIMIT);

		const response = await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", owner.authorization)
			.send({ tag: "one too many" });

		assert.equal(response.status, 402);
		assert.equal(response.body.type, "MOOD_TAGS_LIMIT_REACHED");
	});
});

void describe("PATCH and DELETE /users/me/mood-tags/:tag", () => {
	void it("renames a tag on every game and keeps its description", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const cozy = uniqueTag("cozy");
		const comfy = uniqueTag("comfy");
		await replaceGameTags(owner.authorization, game.id, [cozy]).expect(200);
		await api()
			.patch(`${MY_TAGS_PATH}/${cozy}`)
			.set("Authorization", owner.authorization)
			.send({ description: "Warm" })
			.expect(200);

		const response = await api()
			.patch(`${MY_TAGS_PATH}/${cozy}`)
			.set("Authorization", owner.authorization)
			.send({ newTag: comfy });

		assert.equal(response.status, 200);
		assert.equal(response.body.data.tag, comfy);
		const fetched = await api()
			.get(gameTagsPath(game.id))
			.set("Authorization", owner.authorization);
		assert.deepEqual(fetched.body.data.tags, [comfy]);
		const tags = await getOwnTags(owner.authorization, [cozy, comfy]);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.usageCount, entry.description]),
			[[comfy, 1, "Warm"]]
		);
	});

	void it("lets a free user over the limit rename a tag", async () => {
		const owner = await createUserWithSession("user");
		await seedTagNames(owner.user.id, FREE_TAG_LIMIT);

		const response = await api()
			.patch(`${MY_TAGS_PATH}/seeded 0`)
			.set("Authorization", owner.authorization)
			.send({ newTag: "renamed" });

		assert.equal(response.status, 200);
	});

	void it("rejects an empty update with 422 COMMON_SCHEMA_INVALID", async () => {
		const owner = await createUserWithSession();

		const response = await api()
			.patch(`${MY_TAGS_PATH}/cozy`)
			.set("Authorization", owner.authorization)
			.send({});

		assert.equal(response.status, 422);
		assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
	});

	void it("answers 404 MOOD_TAGS_TAG_NOT_FOUND when renaming an unknown tag", async () => {
		const owner = await createUserWithSession();

		const response = await api()
			.patch(`${MY_TAGS_PATH}/ghost`)
			.set("Authorization", owner.authorization)
			.send({ newTag: "spirit" });

		assert.equal(response.status, 404);
		assert.equal(response.body.type, "MOOD_TAGS_TAG_NOT_FOUND");
	});

	void it("deletes a tag from every game and from the user's tags", async () => {
		const owner = await createUserWithSession();
		const [first, second] = await Promise.all([createGame(), createGame()]);
		const cozy = uniqueTag("cozy");
		const short = uniqueTag("short");
		await replaceGameTags(owner.authorization, first.id, [
			cozy,
			short
		]).expect(200);
		await replaceGameTags(owner.authorization, second.id, [cozy]).expect(
			200
		);

		const response = await api()
			.delete(`${MY_TAGS_PATH}/${cozy}`)
			.set("Authorization", owner.authorization);

		assert.equal(response.status, 204);
		const tags = await getOwnTags(owner.authorization, [cozy, short]);
		assert.deepEqual(
			tags.map(entry => entry.tag),
			[short]
		);
		const fetched = await api()
			.get(gameTagsPath(second.id))
			.set("Authorization", owner.authorization);
		assert.deepEqual(fetched.body.data.tags, []);
	});

	void it("does not touch another user's tag and answers 404 MOOD_TAGS_TAG_NOT_FOUND", async () => {
		const owner = await createUserWithSession();
		const intruder = await createUserWithSession();
		const game = await createGame();
		const cozy = uniqueTag("cozy");
		await replaceGameTags(owner.authorization, game.id, [cozy]).expect(200);

		const response = await api()
			.delete(`${MY_TAGS_PATH}/${cozy}`)
			.set("Authorization", intruder.authorization);

		assert.equal(response.status, 404);
		assert.equal(response.body.type, "MOOD_TAGS_TAG_NOT_FOUND");
		const tags = await getOwnTags(owner.authorization, [cozy]);
		assert.equal(tags.length, 1);
	});
});

void describe("Tag codes and punctuation tags", () => {
	void it("shows one tag per code, named as it was last written", async () => {
		const owner = await createUserWithSession();
		const [first, second] = await Promise.all([createGame(), createGame()]);
		const post = (body: object) =>
			api()
				.post(MY_TAGS_PATH)
				.set("Authorization", owner.authorization)
				.send(body);
		await post({ tag: "cine", description: "Movies", icon: "star" }).expect(
			201
		);
		await replaceGameTags(owner.authorization, first.id, ["cine"]).expect(
			200
		);

		const renamed = await post({ tag: "cine 🚬" }).expect(200);
		await replaceGameTags(owner.authorization, second.id, ["cine"]).expect(
			200
		);

		assert.equal(renamed.body.data.description, "Movies");
		const tags = await getMyTags(owner.authorization);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.code, entry.usageCount]),
			[["cine 🚬", "cine", 2]]
		);
	});

	void it("unites two tags when one is renamed to a spelling of the other", async () => {
		const owner = await createUserWithSession();
		const [shared, onlyFilm] = await Promise.all([
			createGame(),
			createGame()
		]);
		await replaceGameTags(owner.authorization, shared.id, [
			"cine",
			"film"
		]).expect(200);
		await replaceGameTags(owner.authorization, onlyFilm.id, [
			"film"
		]).expect(200);

		await api()
			.patch(`${MY_TAGS_PATH}/film`)
			.set("Authorization", owner.authorization)
			.send({ newTag: "cine 🗿" })
			.expect(200);

		const tags = await getMyTags(owner.authorization);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.code, entry.usageCount]),
			[["cine 🗿", "cine", 2]]
		);
	});

	void it("saves one tag when a game gets two spellings of it", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();

		await replaceGameTags(owner.authorization, game.id, [
			"cine",
			"cine 🚬🗿"
		]).expect(200);

		const tags = await getMyTags(owner.authorization);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.code]),
			[["cine", "cine"]]
		);
	});

	void it("keeps the date of the tags that stay and only touches the rest", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const taggedAt = new Date("2026-01-01T00:00:00.000Z");
		await replaceGameTags(owner.authorization, game.id, [
			"cozy",
			"short"
		]).expect(200);
		await UserGameTag.update(
			{ createdAt: taggedAt },
			{ where: { userId: owner.user.id }, silent: true }
		);

		await replaceGameTags(owner.authorization, game.id, [
			"c++",
			"cozy"
		]).expect(200);

		const rows = await UserGameTag.findAll({
			where: { userId: owner.user.id, gameId: game.id },
			order: [["tag", "ASC"]]
		});
		assert.deepEqual(
			rows.map(row => [row.tag, row.code]),
			[
				["c++", "c-plus-plus"],
				["cozy", "cozy"]
			]
		);
		assert.equal(rows[1]!.createdAt.getTime(), taggedAt.getTime());
		assert.notEqual(rows[0]!.createdAt.getTime(), taggedAt.getTime());
	});

	void it("writes the code of the new name when renaming", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		await replaceGameTags(owner.authorization, game.id, ["c"]).expect(200);

		const response = await patchTag(owner.authorization, "c", {
			newTag: "c#"
		});

		assert.deepEqual(response.body.data, { tag: "c#", code: "c-sharp" });
		const rows = await UserGameTag.findAll({
			where: { userId: owner.user.id }
		});
		assert.deepEqual(
			rows.map(row => [row.tag, row.code]),
			[["c#", "c-sharp"]]
		);
	});

	for (const tag of ["...", "/", "!!!"])
		void it(`rejects ${tag} on every way of creating a tag with 422 MOOD_TAGS_UNREADABLE_TAG`, async () => {
			const owner = await createUserWithSession("premium");
			const game = await createGame();
			await postTag(owner.authorization, { tag: "cozy" }).expect(201);

			const responses = [
				await postTag(owner.authorization, { tag }),
				await replaceGameTags(owner.authorization, game.id, [
					"cozy",
					tag
				]),
				await patchTag(owner.authorization, "cozy", { newTag: tag }),
				await patchTag(owner.authorization, tag, { icon: "star" })
			];

			for (const response of responses) {
				assert.equal(response.status, 422);
				assert.equal(response.body.type, "MOOD_TAGS_UNREADABLE_TAG");
			}
			const tags = await getMyTags(owner.authorization);
			assert.deepEqual(
				tags.map(entry => [entry.tag, entry.usageCount]),
				[["cozy", 0]]
			);
		});

	void it("accepts a new name of 15 characters and rejects one of 16 everywhere it can be written", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const longest = "x".repeat(15);
		const tooLong = "x".repeat(16);
		await createTag(owner.authorization, longest).expect(201);

		const responses = [
			await createTag(owner.authorization, tooLong),
			await replaceGameTags(owner.authorization, game.id, [tooLong]),
			await api()
				.patch(`${MY_TAGS_PATH}/${longest}`)
				.set("Authorization", owner.authorization)
				.send({ newTag: tooLong })
		];

		for (const response of responses) {
			assert.equal(response.status, 422);
			assert.equal(response.body.type, "MOOD_TAGS_INVALID_TAG");
		}
		assert.deepEqual(
			(await getMyTags(owner.authorization)).map(({ tag }) => tag),
			[longest]
		);
	});

	void it("lets the owner of an old long tag keep it, reuse it and shorten it", async () => {
		const owner = await createUserWithSession();
		const [game, another] = await Promise.all([createGame(), createGame()]);
		const oldTag = "games to play with friends";
		await createGameTags(owner.user.id, game.id, [oldTag]);

		await replaceGameTags(owner.authorization, game.id, [
			oldTag,
			"cozy"
		]).expect(200);
		await replaceGameTags(owner.authorization, another.id, [oldTag]).expect(
			200
		);
		await api()
			.patch(`${MY_TAGS_PATH}/${encodeURIComponent(oldTag)}`)
			.set("Authorization", owner.authorization)
			.send({ newTag: "with friends" })
			.expect(200);

		assert.deepEqual(
			(await getMyTags(owner.authorization)).map(entry => [
				entry.tag,
				entry.usageCount
			]),
			[
				["with friends", 2],
				["cozy", 1]
			]
		);
	});

	void it("lets the owner of an old punctuation tag keep saving the game", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		await createGameTags(owner.user.id, game.id, ["..."]);

		const response = await replaceGameTags(owner.authorization, game.id, [
			"...",
			"cozy"
		]);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data, { tags: ["...", "cozy"] });
	});

	void it("answers every simultaneous save of a premium user without a conflict", async () => {
		const owner = await createUserWithSession("premium");
		const game = await createGame();

		const responses = await Promise.all(
			Array.from({ length: 5 }, () =>
				replaceGameTags(owner.authorization, game.id, ["cozy", "short"])
			)
		);

		assert.ok(responses.every(response => response.status === 200));
		assert.equal(
			await UserGameTag.count({ where: { userId: owner.user.id } }),
			2
		);
	});
});

void describe("GET /users/me/mood-tags", () => {
	void it("lists only the caller's tags", async () => {
		const owner = await createUserWithSession();
		const other = await createUserWithSession();
		const tag = uniqueTag("someone else");
		await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", other.authorization)
			.send({ tag })
			.expect(201);

		const tags = await getMyTags(owner.authorization);

		assert.deepEqual(tags, []);
	});

	void it("keeps the caller's usage and description when another user shares the tag name", async () => {
		const owner = await createUserWithSession();
		const other = await createUserWithSession();
		const game = await createGame();
		const tag = uniqueTag("shared");
		await replaceGameTags(owner.authorization, game.id, [tag]).expect(200);
		await api()
			.post(MY_TAGS_PATH)
			.set("Authorization", other.authorization)
			.send({ tag, description: "Not mine" })
			.expect(201);

		const tags = await getMyTags(owner.authorization);

		assert.deepEqual(tags, [
			{
				tag,
				code: toTagCode(tag),
				usageCount: 1,
				description: null,
				favoriteOrder: null,
				icon: null,
				color: null
			}
		]);
	});
});

function postTag(authorization: string, body: Record<string, unknown>) {
	return api()
		.post(MY_TAGS_PATH)
		.set("Authorization", authorization)
		.send(body);
}

function patchTag(
	authorization: string,
	tag: string,
	body: Record<string, unknown>
) {
	return api()
		.patch(`${MY_TAGS_PATH}/${encodeURIComponent(tag)}`)
		.set("Authorization", authorization)
		.send(body);
}

async function getOwnTag(authorization: string, tag: string) {
	const [entry] = await getOwnTags(authorization, [tag]);
	return entry;
}

function appearanceOf(
	entry: { icon: string | null; color: string | null } | undefined
) {
	return entry ? { icon: entry.icon, color: entry.color } : undefined;
}

const INVALID_APPEARANCES = [
	["an unknown icon", { icon: "rocket" }],
	["an icon in another case", { icon: "BOLT" }],
	["an empty icon", { icon: "" }],
	["a numeric icon", { icon: 7 }],
	["a hex color", { color: "#ff0000" }],
	["a color in another case", { color: "Rose" }],
	["an empty color", { color: "" }],
	["a color array", { color: ["rose"] }]
] as const;

void describe("Tag icon and color", () => {
	void it("creates a tag with an icon and a color and lists them", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("styled");

		const response = await postTag(owner.authorization, {
			tag,
			icon: "bolt",
			color: "rose"
		});

		assert.equal(response.status, 201);
		assert.deepEqual(response.body.data, {
			tag,
			code: toTagCode(tag),
			description: null,
			icon: "bolt",
			color: "rose"
		});
		assert.deepEqual(
			appearanceOf(await getOwnTag(owner.authorization, tag)),
			{
				icon: "bolt",
				color: "rose"
			}
		);
	});

	void it("accepts explicit nulls on create", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("plain");

		const response = await postTag(owner.authorization, {
			tag,
			icon: null,
			color: null
		});

		assert.equal(response.status, 201);
		assert.equal(response.body.data.icon, null);
		assert.equal(response.body.data.color, null);
	});

	void it("replaces only the icon or color that is picked again", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("existing");
		await postTag(owner.authorization, {
			tag,
			icon: "star",
			color: "sky"
		}).expect(201);

		const response = await postTag(owner.authorization, {
			tag,
			icon: "flag",
			color: null
		});

		assert.equal(response.status, 200);
		assert.deepEqual(appearanceOf(response.body.data), {
			icon: "flag",
			color: "sky"
		});
		assert.deepEqual(
			appearanceOf(await getOwnTag(owner.authorization, tag)),
			{
				icon: "flag",
				color: "sky"
			}
		);
	});

	for (const [description, appearance] of INVALID_APPEARANCES) {
		void it(`rejects ${description} on create and on update with 422 COMMON_SCHEMA_INVALID`, async () => {
			const owner = await createUserWithSession();
			const tag = uniqueTag("invalid");
			await postTag(owner.authorization, {
				tag,
				icon: "list",
				color: "teal"
			}).expect(201);

			const created = await postTag(owner.authorization, {
				tag: uniqueTag("never"),
				...appearance
			});
			const updated = await patchTag(
				owner.authorization,
				tag,
				appearance
			);

			for (const response of [created, updated]) {
				assert.equal(response.status, 422);
				assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
			}
			const tags = await getMyTags(owner.authorization);
			assert.deepEqual(
				tags.map(entry => [entry.tag, entry.icon, entry.color]),
				[[tag, "list", "teal"]]
			);
		});
	}

	void it("updates the icon and the color independently, keeping the rest", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("partial");
		await postTag(owner.authorization, {
			tag,
			description: "Kept",
			icon: "star",
			color: "sky"
		}).expect(201);

		await patchTag(owner.authorization, tag, { icon: "bolt" }).expect(200);
		const afterIcon = await getOwnTag(owner.authorization, tag);
		await patchTag(owner.authorization, tag, { color: "emerald" }).expect(
			200
		);
		const afterColor = await getOwnTag(owner.authorization, tag);
		await patchTag(owner.authorization, tag, {
			description: "Changed"
		}).expect(200);
		const afterDescription = await getOwnTag(owner.authorization, tag);

		assert.deepEqual(appearanceOf(afterIcon), {
			icon: "bolt",
			color: "sky"
		});
		assert.deepEqual(appearanceOf(afterColor), {
			icon: "bolt",
			color: "emerald"
		});
		assert.deepEqual(appearanceOf(afterDescription), {
			icon: "bolt",
			color: "emerald"
		});
		assert.equal(afterDescription?.description, "Changed");
	});

	void it("clears the icon or the color with null", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("clear");
		await postTag(owner.authorization, {
			tag,
			icon: "star",
			color: "sky"
		}).expect(201);

		await patchTag(owner.authorization, tag, { icon: null }).expect(200);
		const withoutIcon = await getOwnTag(owner.authorization, tag);
		await patchTag(owner.authorization, tag, { color: null }).expect(200);
		const withoutBoth = await getOwnTag(owner.authorization, tag);

		assert.deepEqual(appearanceOf(withoutIcon), {
			icon: null,
			color: "sky"
		});
		assert.deepEqual(appearanceOf(withoutBoth), {
			icon: null,
			color: null
		});
	});

	void it("creates the metadata of a tag that only exists on games", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const tag = uniqueTag("on games");
		await replaceGameTags(owner.authorization, game.id, [tag]).expect(200);

		const response = await patchTag(owner.authorization, tag, {
			icon: "sports_esports",
			color: "purple"
		});

		assert.equal(response.status, 200);
		const metas = await MoodTagMeta.findAll({
			where: { userId: owner.user.id, tag }
		});
		assert.equal(metas.length, 1);
		const entry = await getOwnTag(owner.authorization, tag);
		assert.deepEqual(
			[entry?.usageCount, entry?.description, entry?.icon, entry?.color],
			[1, null, "sports_esports", "purple"]
		);
	});

	void it("renames and sets the icon in the same request", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const oldTag = uniqueTag("before");
		const newTag = uniqueTag("after");
		await replaceGameTags(owner.authorization, game.id, [oldTag]).expect(
			200
		);

		await patchTag(owner.authorization, oldTag, {
			newTag,
			icon: "flag"
		}).expect(200);

		const tags = await getOwnTags(owner.authorization, [oldTag, newTag]);
		assert.deepEqual(
			tags.map(entry => [
				entry.tag,
				entry.usageCount,
				entry.icon,
				entry.color
			]),
			[[newTag, 1, "flag", null]]
		);
	});

	void it("keeps the icon and the color when renaming", async () => {
		const owner = await createUserWithSession();
		const oldTag = uniqueTag("old");
		const newTag = uniqueTag("new");
		await postTag(owner.authorization, {
			tag: oldTag,
			icon: "schedule",
			color: "slate"
		}).expect(201);

		await patchTag(owner.authorization, oldTag, { newTag }).expect(200);

		const tags = await getOwnTags(owner.authorization, [oldTag, newTag]);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.icon, entry.color]),
			[[newTag, "schedule", "slate"]]
		);
	});

	for (const [description, target, expected] of [
		[
			"keeps the target icon and color when merging into a styled tag",
			{ icon: "star", color: "sky" },
			{ icon: "star", color: "sky" }
		],
		[
			"takes the source icon and color when the target has none",
			{ icon: null, color: null },
			{ icon: "bolt", color: "rose" }
		],
		[
			"fills only what the target is missing when merging",
			{ icon: "star", color: null },
			{ icon: "star", color: "rose" }
		]
	] as const) {
		void it(description, async () => {
			const owner = await createUserWithSession();
			const game = await createGame();
			const source = uniqueTag("source");
			const destination = uniqueTag("destination");
			await postTag(owner.authorization, {
				tag: source,
				icon: "bolt",
				color: "rose"
			}).expect(201);
			await postTag(owner.authorization, {
				tag: destination,
				...target
			}).expect(201);
			await replaceGameTags(owner.authorization, game.id, [
				source,
				destination
			]).expect(200);

			await patchTag(owner.authorization, source, {
				newTag: destination
			}).expect(200);

			const tags = await getOwnTags(owner.authorization, [
				source,
				destination
			]);
			assert.deepEqual(
				tags.map(entry => [
					entry.tag,
					entry.usageCount,
					entry.icon,
					entry.color
				]),
				[[destination, 1, expected.icon, expected.color]]
			);
		});
	}

	void it("takes the source icon and color when merging into a tag that only exists on games", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const source = uniqueTag("styled source");
		const destination = uniqueTag("bare destination");
		await postTag(owner.authorization, {
			tag: source,
			icon: "military_tech",
			color: "teal"
		}).expect(201);
		await replaceGameTags(owner.authorization, game.id, [
			destination
		]).expect(200);

		await patchTag(owner.authorization, source, {
			newTag: destination
		}).expect(200);

		assert.deepEqual(
			appearanceOf(await getOwnTag(owner.authorization, destination)),
			{
				icon: "military_tech",
				color: "teal"
			}
		);
	});

	void it("forgets the icon and the color after deleting and recreating a tag", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("reborn");
		await postTag(owner.authorization, {
			tag,
			icon: "star",
			color: "sky"
		}).expect(201);
		await api()
			.delete(`${MY_TAGS_PATH}/${encodeURIComponent(tag)}`)
			.set("Authorization", owner.authorization)
			.expect(204);

		const response = await postTag(owner.authorization, { tag });

		assert.equal(response.status, 201);
		assert.deepEqual(appearanceOf(response.body.data), {
			icon: null,
			color: null
		});
	});

	void it("does not touch another user's tag with the same name", async () => {
		const owner = await createUserWithSession();
		const other = await createUserWithSession();
		const tag = uniqueTag("shared name");
		await postTag(owner.authorization, {
			tag,
			icon: "star",
			color: "sky"
		}).expect(201);
		await postTag(other.authorization, { tag }).expect(201);

		await patchTag(other.authorization, tag, {
			icon: "bolt",
			color: "rose"
		}).expect(200);

		assert.deepEqual(
			appearanceOf(await getOwnTag(owner.authorization, tag)),
			{
				icon: "star",
				color: "sky"
			}
		);
	});

	void it("stops a free user over the limit from creating a new tag through its icon", async () => {
		const owner = await createUserWithSession("user");
		await seedTagNames(owner.user.id, FREE_TAG_LIMIT);

		const fresh = await patchTag(owner.authorization, uniqueTag("fresh"), {
			icon: "star"
		});
		const existing = await patchTag(owner.authorization, "seeded 0", {
			icon: "star"
		});

		assert.equal(fresh.status, 402);
		assert.equal(fresh.body.type, "MOOD_TAGS_LIMIT_REACHED");
		assert.equal(existing.status, 200);
		assert.equal(
			await MoodTagMeta.count({ where: { userId: owner.user.id } }),
			FREE_TAG_LIMIT
		);
	});

	void it("settles repeated and simultaneous updates on a tag without metadata into one row", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const tag = uniqueTag("racing");
		await replaceGameTags(owner.authorization, game.id, [tag]).expect(200);
		const icons = ["bolt", "star", "flag", "list", "tv"] as const;

		const responses = await Promise.all([
			...icons.map(icon => patchTag(owner.authorization, tag, { icon })),
			patchTag(owner.authorization, tag, { color: "purple" }),
			patchTag(owner.authorization, tag, { color: "purple" })
		]);

		for (const response of responses) assert.equal(response.status, 200);
		const metas = await MoodTagMeta.findAll({
			where: { userId: owner.user.id, tag }
		});
		assert.equal(metas.length, 1);
		assert.ok(icons.includes(metas[0]!.icon as (typeof icons)[number]));
		assert.equal(metas[0]!.color, "purple");
	});

	void it("leaves the same values after the same update is sent several times in a row", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("double click");
		await postTag(owner.authorization, { tag }).expect(201);

		for (let attempt = 0; attempt < 3; attempt++)
			await patchTag(owner.authorization, tag, {
				icon: "check_circle",
				color: "brand"
			}).expect(200);

		const tags = await getMyTags(owner.authorization);
		assert.deepEqual(
			tags.map(entry => [entry.tag, entry.icon, entry.color]),
			[[tag, "check_circle", "brand"]]
		);
	});

	void it("survives a rename racing an icon update without duplicating the tag", async () => {
		const owner = await createUserWithSession();
		const game = await createGame();
		const oldTag = uniqueTag("racer");
		const newTag = uniqueTag("renamed racer");
		await postTag(owner.authorization, {
			tag: oldTag,
			color: "sky"
		}).expect(201);
		await replaceGameTags(owner.authorization, game.id, [oldTag]).expect(
			200
		);

		const [renamed, styled] = await Promise.all([
			patchTag(owner.authorization, oldTag, { newTag }),
			patchTag(owner.authorization, newTag, { icon: "bolt" })
		]);

		assert.equal(renamed.status, 200);
		assert.equal(styled.status, 200);
		const tags = await getOwnTags(owner.authorization, [oldTag, newTag]);
		assert.deepEqual(
			tags.map(entry => [
				entry.tag,
				entry.usageCount,
				entry.icon,
				entry.color
			]),
			[[newTag, 1, "bolt", "sky"]]
		);
	});
});
