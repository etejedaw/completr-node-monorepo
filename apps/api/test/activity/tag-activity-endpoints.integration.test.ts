import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Backlog } from "../../src/backlog/backlog.model";
import { UserFollower } from "../../src/user-followers/user-follower.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { eventually } from "../helpers/eventually.helper";
import { createGame, createPlatform } from "../helpers/factories.helper";

useTestDatabase();

interface TagEntry {
	type: string;
	target: { name: string; code: string; gamesCount: number };
}

async function tagEntries(viewer: Account) {
	const response = await api()
		.get("/feed")
		.set("Authorization", viewer.authorization)
		.expect(200);
	return (response.body.data.activities as TagEntry[])
		.filter(({ type }) => type === "games_tagged")
		.map(({ target }) => [target.name, target.code, target.gamesCount])
		.sort();
}

async function expectEntries(
	viewer: Account,
	expected: [string, string, number][]
) {
	await eventually(async () =>
		assert.deepEqual(await tagEntries(viewer), expected)
	);
}

function saveTags(account: Account, gameId: string, tags: string[]) {
	return api()
		.put(`/users/me/games/${gameId}/mood-tags`)
		.set("Authorization", account.authorization)
		.send({ tags })
		.expect(200);
}

async function addToLibrary(account: Account, gameId: string, isPublic = true) {
	const platform = await createPlatform();
	await Backlog.create({
		userId: account.user.id,
		gameId,
		platformId: platform.id,
		status: "not_started",
		score: 4,
		duration: 10,
		isPublic
	});
}

async function followedOwner() {
	const [owner, follower] = await Promise.all([
		createUserWithSession(),
		createUserWithSession()
	]);
	await UserFollower.create({
		followerId: follower.user.id,
		followingId: owner.user.id
	});
	return { owner, follower };
}

void describe("tag endpoints feeding the activity", () => {
	void it("records a full set of tags, ignores a repeated save and follows the removals", async () => {
		const { owner, follower } = await followedOwner();
		const game = await createGame();
		const tags = Array.from({ length: 10 }, (_, index) => `tag ${index}`);

		await saveTags(owner, game.id, tags);
		await saveTags(owner, game.id, tags);
		await expectEntries(
			follower,
			tags.map((tag, index) => [tag, `tag-${index}`, 1])
		);

		await saveTags(owner, game.id, ["tag 3"]);
		await expectEntries(follower, [["tag 3", "tag-3", 1]]);
	});

	void it("groups the games added in bulk and hides from others the private ones", async () => {
		const { owner, follower } = await followedOwner();
		const games = await Promise.all([
			createGame(),
			createGame(),
			createGame()
		]);
		await addToLibrary(owner, games[0].id);
		await addToLibrary(owner, games[1].id);
		await addToLibrary(owner, games[2].id, false);
		await api()
			.post("/users/me/mood-tags")
			.set("Authorization", owner.authorization)
			.send({ tag: "cine 🚬🗿" })
			.expect(201);
		assert.deepEqual(await tagEntries(owner), []);

		await api()
			.post(
				`/users/me/mood-tags/${encodeURIComponent("cine 🚬🗿")}/games`
			)
			.set("Authorization", owner.authorization)
			.send({ gameIds: games.map(game => game.id) })
			.expect(200);

		await expectEntries(owner, [["cine 🚬🗿", "cine", 3]]);
		await expectEntries(follower, [["cine 🚬🗿", "cine", 2]]);
	});

	void it("renames and deletes the entries together with the tag", async () => {
		const { owner, follower } = await followedOwner();
		const game = await createGame();
		await saveTags(owner, game.id, ["pixel art"]);
		await expectEntries(follower, [["pixel art", "pixel-art", 1]]);

		await api()
			.patch("/users/me/mood-tags/pixel%20art")
			.set("Authorization", owner.authorization)
			.send({ newTag: "c++" })
			.expect(200);
		assert.deepEqual(await tagEntries(follower), [
			["c++", "c-plus-plus", 1]
		]);

		await api()
			.delete(`/users/me/mood-tags/${encodeURIComponent("c++")}`)
			.set("Authorization", owner.authorization)
			.expect(204);
		assert.deepEqual(await tagEntries(follower), []);
	});

	void it("records the tags of a run created with them", async () => {
		const { owner, follower } = await followedOwner();
		const [game, platform] = await Promise.all([
			createGame(),
			createPlatform()
		]);

		await api()
			.post("/users/me/backlog")
			.set("Authorization", owner.authorization)
			.send({
				gameId: game.id,
				platformId: platform.id,
				score: 4,
				duration: 10,
				moodTags: ["cozy"]
			})
			.expect(201);

		await expectEntries(follower, [["cozy", "cozy", 1]]);
	});
});
