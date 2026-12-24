import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { MoodTagMeta } from "../../src/mood-tags/mood-tag-meta.model";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createBacklog,
	createGame,
	createGameScore,
	createGameTags,
	createGameTime,
	createPlatform,
	createScoreSource,
	createShelfEntries
} from "../helpers/factories.helper";

useTestDatabase(async () => {
	await createScoreSource({ code: "completr", scale: 5 });
});

interface OwnTagGamesBody {
	tag: string;
	code: string;
	total: number;
	games: {
		id: string;
		code: string;
		title: string;
		coverUrl: string | null;
		backgroundUrl: string | null;
		ratio: number | null;
	}[];
}

function uniqueTag(label: string) {
	return `${label.slice(0, 8)} ${randomUUID().slice(0, 6)}`;
}

function gamesPath(tag: string) {
	return `/users/me/mood-tags/${encodeURIComponent(tag)}/games`;
}

function requestTagGames(authorization: string, tag: string, query = "") {
	return api()
		.get(`${gamesPath(tag)}${query}`)
		.set("Authorization", authorization);
}

async function getOwnTagGames(authorization: string, tag: string, query = "") {
	const response = await requestTagGames(authorization, tag, query).expect(
		200
	);
	return response.body.data as OwnTagGamesBody;
}

async function getUsageCount(authorization: string, tag: string) {
	const response = await api()
		.get("/users/me/mood-tags")
		.set("Authorization", authorization)
		.expect(200);
	const tags = response.body.data.tags as {
		tag: string;
		usageCount: number;
	}[];
	return tags.find(entry => entry.tag === tag)?.usageCount;
}

async function createTaggedGames(
	userId: string,
	tag: string,
	titles: string[]
) {
	const games = await Promise.all(
		titles.map(title => createGame({ title }))
	);
	await Promise.all(
		games.map(game => createGameTags(userId, game.id, [tag]))
	);
	return games;
}

function byId(first: string, second: string) {
	return first.localeCompare(second);
}

void describe("GET /users/me/mood-tags/:tag/games", () => {
	void it("returns the ratio summary of every tagged game without players", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("ratio");
		const [game] = await createTaggedGames(owner.user.id, tag, ["Rated"]);
		await createGameScore(game!.id, "completr", 4);
		await createGameTime(game!.id, "completr", 10);

		const page = await getOwnTagGames(owner.authorization, tag);

		assert.deepEqual(page, {
			tag,
			code: tag.replace(" ", "-"),
			total: 1,
			games: [
				{
					id: game!.id,
					code: game!.code,
					title: "Rated",
					coverUrl: null,
					backgroundUrl: null,
					ratio: 8
				}
			]
		});
	});

	void it("paginates by title and id without repeating or losing games", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("pages");
		const twins = await createTaggedGames(owner.user.id, tag, [
			"Beta",
			"Beta",
			"Beta",
			"Beta"
		]);
		const [alpha, gamma] = await createTaggedGames(owner.user.id, tag, [
			"Alpha",
			"Gamma"
		]);
		const expected = [
			alpha!.id,
			...twins.map(game => game.id).sort(byId),
			gamma!.id
		];

		const pages = await Promise.all(
			[4, 0, 2, 0].map(offset =>
				getOwnTagGames(
					owner.authorization,
					tag,
					`?limit=2&offset=${offset}`
				)
			)
		);
		const ids = [1, 2, 0].flatMap(index =>
			pages[index]!.games.map(game => game.id)
		);

		assert.deepEqual(ids, expected);
		assert.deepEqual(pages[3], pages[1]);
		assert.ok(pages.every(page => page.total === 6));
		const beyond = await getOwnTagGames(
			owner.authorization,
			tag,
			"?offset=600"
		);
		assert.deepEqual([beyond.total, beyond.games], [6, []]);
	});

	void it("returns 24 games by default and up to 48", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("limits");
		await createTaggedGames(
			owner.user.id,
			tag,
			Array.from({ length: 25 }, (_, index) => `Game ${index}`)
		);

		const first = await getOwnTagGames(owner.authorization, tag);
		const all = await getOwnTagGames(
			owner.authorization,
			tag,
			"?limit=48"
		);

		assert.equal(first.games.length, 24);
		assert.equal(all.games.length, 25);
	});

	void it("includes games in the library, in My Shelf, outside both, private and inactive", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("anywhere");
		const platform = await createPlatform();
		const games = await createTaggedGames(owner.user.id, tag, [
			"A backlog",
			"B shelf",
			"C outside",
			"D private",
			"E inactive"
		]);
		const [backlog, shelf, , hidden, inactive] = games;
		await createBacklog(owner.user.id, backlog!.id, platform.id);
		await createShelfEntries(owner.user.id, shelf!.id, platform.id, 2);
		const privateRun = await createBacklog(
			owner.user.id,
			hidden!.id,
			platform.id
		);
		await privateRun.update({ isPublic: false });
		await inactive!.update({ isActive: false });

		const page = await getOwnTagGames(owner.authorization, tag);

		assert.deepEqual(
			page.games.map(game => game.id),
			games.map(game => game.id)
		);
		assert.equal(page.total, 5);
		assert.equal(await getUsageCount(owner.authorization, tag), 5);
	});

	void it("answers an empty list for a tag without games", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("empty");
		await MoodTagMeta.create({ userId: owner.user.id, tag });

		const page = await getOwnTagGames(owner.authorization, tag);

		assert.deepEqual([page.tag, page.total, page.games], [tag, 0, []]);
	});

	void it("answers 404 for an unknown tag or the tag of another user", async () => {
		const [owner, stranger] = await Promise.all([
			createUserWithSession(),
			createUserWithSession()
		]);
		const tag = uniqueTag("foreign");
		await createTaggedGames(owner.user.id, tag, ["Mine"]);

		for (const missing of [tag, uniqueTag("unknown"), "' OR 1=1 --"]) {
			const response = await requestTagGames(
				stranger.authorization,
				missing
			);
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "MOOD_TAGS_TAG_NOT_FOUND");
		}
	});

	void it("finds a tag with emojis, spaces, accents or URL symbols", async () => {
		const owner = await createUserWithSession();
		const names = [
			"cine 🚬🗿",
			"dia de lluvia",
			"co-op / 2p",
			"100% #?&"
		];
		await Promise.all(
			names.map(name => createTaggedGames(owner.user.id, name, [name]))
		);

		for (const name of names) {
			const page = await getOwnTagGames(owner.authorization, name);
			assert.equal(page.tag, name);
			assert.deepEqual(
				page.games.map(game => game.title),
				[name]
			);
		}
		const typed = await getOwnTagGames(
			owner.authorization,
			"  Día   de Lluvia "
		);
		assert.equal(typed.tag, "dia de lluvia");
	});

	void it("keeps two own tags with the same code apart", async () => {
		const owner = await createUserWithSession();
		await createTaggedGames(owner.user.id, "cine", ["Plain"]);
		await createTaggedGames(owner.user.id, "cine 🚬", ["Smoking"]);

		const [plain, smoking] = await Promise.all(
			["cine", "cine 🚬"].map(name =>
				getOwnTagGames(owner.authorization, name)
			)
		);

		assert.equal(plain!.code, smoking!.code);
		assert.deepEqual(
			[plain!, smoking!].map(page => [
				page.total,
				page.games.map(game => game.title)
			]),
			[
				[1, ["Plain"]],
				[1, ["Smoking"]]
			]
		);
	});

	void it("stops answering the old name once the tag is renamed or deleted", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("old");
		const renamed = uniqueTag("new");
		await createTaggedGames(owner.user.id, tag, ["Moved"]);
		const tagPath = (name: string) =>
			`/users/me/mood-tags/${encodeURIComponent(name)}`;

		await api()
			.patch(tagPath(tag))
			.set("Authorization", owner.authorization)
			.send({ newTag: renamed })
			.expect(200);
		await requestTagGames(owner.authorization, tag).expect(404);
		const page = await getOwnTagGames(owner.authorization, renamed);
		assert.equal(page.total, 1);

		await api()
			.delete(tagPath(renamed))
			.set("Authorization", owner.authorization)
			.expect(204);
		await requestTagGames(owner.authorization, renamed).expect(404);
	});

	void it("requires a valid session", async () => {
		const missing = await api().get(gamesPath("cozy"));
		const forged = await requestTagGames("Bearer a.b.c", "cozy");

		assert.equal(missing.status, 422);
		assert.equal(missing.body.type, "AUTH_SCHEMA_INVALID");
		assert.equal(forged.status, 401);
		assert.equal(forged.body.type, "AUTH_INVALID_TOKEN");
	});

	void it("rejects invalid pagination and tag names", async () => {
		const owner = await createUserWithSession();
		const tag = uniqueTag("invalid");
		await createTaggedGames(owner.user.id, tag, ["Valid"]);
		const queries = [
			"?limit=0",
			"?limit=49",
			"?limit=abc",
			"?limit=1.5",
			"?limit=2&limit=3",
			"?offset=-1",
			"?offset=1e40",
			"?page=2"
		];

		for (const query of queries) {
			const response = await requestTagGames(
				owner.authorization,
				tag,
				query
			);
			assert.equal(response.status, 422, query);
		}
		const tooLong = await requestTagGames(
			owner.authorization,
			"x".repeat(41)
		);
		assert.equal(tooLong.status, 422);
		const blank = await requestTagGames(owner.authorization, "   ");
		assert.equal(blank.status, 422);
		assert.equal(blank.body.type, "MOOD_TAGS_INVALID_TAG");
	});
});
