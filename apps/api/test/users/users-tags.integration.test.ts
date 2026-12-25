import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { MoodTagMeta } from "../../src/mood-tags/mood-tag-meta.model";
import { FAVORITE_TAG_PREVIEW_GAMES } from "../../src/mood-tags/mood-tags.constants";
import { toTagCode } from "../../src/mood-tags/utils/to-tag-code.util";
import { UserFollower } from "../../src/user-followers/user-follower.model";
import { User } from "../../src/users/user.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createBacklog,
	createGame,
	createGameTags,
	createPlatform,
	createUser
} from "../helpers/factories.helper";

useTestDatabase();

function uniqueTag(label: string) {
	return `${label.slice(0, 8).trim()} ${randomUUID().slice(0, 6)}`;
}

function tagsPath(username: string) {
	return `/users/${username}/tags`;
}

async function setVisibility(userId: string, values: Record<string, string>) {
	await User.update(values, { where: { id: userId } });
}

async function makeMutual(first: Account, second: Account) {
	await UserFollower.bulkCreate([
		{ followerId: first.user.id, followingId: second.user.id },
		{ followerId: second.user.id, followingId: first.user.id }
	]);
}

async function seedFavorites(owner: Account) {
	const [first, second, plain] = [
		uniqueTag("first"),
		uniqueTag("second"),
		uniqueTag("plain")
	];
	await api()
		.post("/users/me/mood-tags")
		.set("Authorization", owner.authorization)
		.send({ tag: second, description: "Rainy afternoons" })
		.expect(201);
	for (const tag of [first, plain])
		await api()
			.post("/users/me/mood-tags")
			.set("Authorization", owner.authorization)
			.send({ tag })
			.expect(201);
	await api()
		.put("/users/me/mood-tags/favorites")
		.set("Authorization", owner.authorization)
		.send({ tags: [first, second] })
		.expect(200);
	return { first, second, plain };
}

void describe("GET /users/:username/tags", () => {
	void it("returns the favorite tags in order with their description, total and games, and nothing that identifies the owner", async () => {
		const owner = await createUserWithSession();
		const { first, second } = await seedFavorites(owner);

		const response = await api().get(tagsPath(owner.user.username));

		assert.equal(response.status, 200);
		assert.deepEqual(response.body, {
			data: {
				tags: [
					{
						tag: first,
						code: toTagCode(first),
						icon: null,
						color: null,
						description: null,
						total: 0,
						games: []
					},
					{
						tag: second,
						code: toTagCode(second),
						icon: null,
						color: null,
						description: "Rainy afternoons",
						total: 0,
						games: []
					}
				]
			}
		});
		assert.equal(
			JSON.stringify(response.body).includes(owner.user.id),
			false
		);
	});

	void it("returns the icon and color of every favorite and keeps them when the favorites are replaced", async () => {
		const owner = await createUserWithSession();
		const { first, second } = await seedFavorites(owner);
		await api()
			.patch(`/users/me/mood-tags/${encodeURIComponent(first)}`)
			.set("Authorization", owner.authorization)
			.send({ icon: "emoji_events", color: "purple" })
			.expect(200);
		await api()
			.put("/users/me/mood-tags/favorites")
			.set("Authorization", owner.authorization)
			.send({ tags: [second, first] })
			.expect(200);

		const response = await api().get(tagsPath(owner.user.username));

		assert.equal(response.status, 200);
		assert.deepEqual(
			response.body.data.tags.map(
				({ tag, icon, color }: Record<string, unknown>) => ({
					tag,
					icon,
					color
				})
			),
			[
				{ tag: second, icon: null, color: null },
				{ tag: first, icon: "emoji_events", color: "purple" }
			]
		);
	});

	void it("previews the first games of each favorite by title with the full total, only from that owner", async () => {
		const owner = await createUserWithSession();
		const other = await createUser();
		const { first, second, plain } = await seedFavorites(owner);
		const games = await Promise.all(
			Array.from({ length: FAVORITE_TAG_PREVIEW_GAMES + 2 }, (_, index) =>
				createGame({
					title: `Game ${String(index).padStart(2, "0")}`
				})
			)
		);
		for (const game of games)
			await createGameTags(owner.user.id, game.id, [first]);
		await createGameTags(owner.user.id, games[3]!.id, [second, plain]);
		await createGameTags(other.id, games[4]!.id, [second]);

		const response = await api().get(tagsPath(owner.user.username));

		const [many, one] = response.body.data.tags;
		assert.equal(response.body.data.tags.length, 2);
		assert.equal(many.total, games.length);
		assert.deepEqual(
			many.games.map((game: { title: string }) => game.title),
			games.slice(0, FAVORITE_TAG_PREVIEW_GAMES).map(game => game.title)
		);
		assert.equal(one.total, 1);
		assert.equal(one.games[0].id, games[3]!.id);
	});

	void it("leaves the games that are only private out of the preview and the total for everyone but the owner", async () => {
		const owner = await createUserWithSession();
		const friend = await createUserWithSession();
		await makeMutual(owner, friend);
		const { first, second } = await seedFavorites(owner);
		const platform = await createPlatform();
		const [open, hidden] = await Promise.all([
			createGame({ title: "Open" }),
			createGame({ title: "Hidden" })
		]);
		await createBacklog(owner.user.id, open.id, platform.id);
		const hiddenRun = await createBacklog(
			owner.user.id,
			hidden.id,
			platform.id
		);
		await hiddenRun.update({ isPublic: false });
		await createGameTags(owner.user.id, open.id, [first]);
		await createGameTags(owner.user.id, hidden.id, [first, second]);
		const summary = (response: {
			body: {
				data: { tags: { total: number; games: { title: string }[] }[] };
			};
		}) =>
			response.body.data.tags.map(({ total, games }) => ({
				total,
				titles: games.map(game => game.title)
			}));

		const [anonymous, asFriend, asOwner] = await Promise.all([
			api().get(tagsPath(owner.user.username)),
			api()
				.get(tagsPath(owner.user.username))
				.set("Authorization", friend.authorization),
			api()
				.get(tagsPath(owner.user.username))
				.set("Authorization", owner.authorization)
		]);

		for (const response of [anonymous, asFriend])
			assert.deepEqual(summary(response), [
				{ total: 1, titles: ["Open"] },
				{ total: 0, titles: [] }
			]);
		assert.deepEqual(summary(asOwner), [
			{ total: 2, titles: ["Hidden", "Open"] },
			{ total: 1, titles: ["Hidden"] }
		]);
	});

	void it("answers an empty list when the user has no favorites", async () => {
		const owner = await createUser();
		const tag = uniqueTag("nofav");
		await MoodTagMeta.create({
			userId: owner.id,
			tag,
			code: toTagCode(tag)
		});

		const response = await api().get(tagsPath(owner.username));

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data.tags, []);
	});

	void it("answers 404 for an unknown or deactivated user", async () => {
		const deactivated = await createUser({ isActive: false });

		for (const username of ["nobody_tags", deactivated.username]) {
			const response = await api().get(tagsPath(username));
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "USER_NOT_FOUND");
		}
	});

	void it("follows the profile rule before the tag section", async () => {
		const owner = await createUserWithSession();
		await seedFavorites(owner);
		await setVisibility(owner.user.id, {
			profileVisibility: "private",
			tagVisibility: "public"
		});
		const viewer = await createUserWithSession();

		const anonymous = await api().get(tagsPath(owner.user.username));
		const loggedIn = await api()
			.get(tagsPath(owner.user.username))
			.set("Authorization", viewer.authorization);

		for (const response of [anonymous, loggedIn]) {
			assert.equal(response.status, 403);
			assert.equal(response.body.type, "USER_PRIVATE");
		}
	});

	void it("hides a private or friends-only tag section from strangers and opens it to mutual followers", async () => {
		const owner = await createUserWithSession();
		const { first, second } = await seedFavorites(owner);
		const stranger = await createUserWithSession();
		const friend = await createUserWithSession();
		await makeMutual(owner, friend);

		for (const level of ["private", "friends"]) {
			await setVisibility(owner.user.id, { tagVisibility: level });
			const anonymous = await api().get(tagsPath(owner.user.username));
			const loggedIn = await api()
				.get(tagsPath(owner.user.username))
				.set("Authorization", stranger.authorization);
			for (const response of [anonymous, loggedIn]) {
				assert.equal(response.status, 403, level);
				assert.equal(response.body.type, "USER_PRIVATE");
			}
		}

		const asFriend = await api()
			.get(tagsPath(owner.user.username))
			.set("Authorization", friend.authorization);
		assert.equal(asFriend.status, 200);
		assert.deepEqual(
			asFriend.body.data.tags.map((entry: { tag: string }) => entry.tag),
			[first, second]
		);

		await setVisibility(owner.user.id, { tagVisibility: "private" });
		const friendOnPrivate = await api()
			.get(tagsPath(owner.user.username))
			.set("Authorization", friend.authorization);
		assert.equal(friendOnPrivate.status, 403);
	});

	void it("lets the owner read their own private tags", async () => {
		const owner = await createUserWithSession();
		const { first, second } = await seedFavorites(owner);
		await setVisibility(owner.user.id, {
			profileVisibility: "private",
			tagVisibility: "private"
		});

		const response = await api()
			.get(tagsPath(owner.user.username))
			.set("Authorization", owner.authorization);

		assert.equal(response.status, 200);
		assert.deepEqual(
			response.body.data.tags.map((entry: { tag: string }) => entry.tag),
			[first, second]
		);
	});

	void it("answers every parallel request the same while the owner flips the section", async () => {
		const owner = await createUserWithSession();
		await seedFavorites(owner);
		await setVisibility(owner.user.id, { tagVisibility: "private" });

		const responses = await Promise.all(
			Array.from({ length: 6 }, () =>
				api().get(tagsPath(owner.user.username))
			)
		);

		assert.deepEqual(
			responses.map(response => response.status),
			Array(6).fill(403)
		);
		await setVisibility(owner.user.id, { tagVisibility: "public" });
		const opened = await api().get(tagsPath(owner.user.username));
		assert.equal(opened.status, 200);
	});
});

void describe("tagVisibility on /users/me", () => {
	void it("starts public for a new account and is returned by GET /users/me", async () => {
		const owner = await createUserWithSession();

		const response = await api()
			.get("/users/me")
			.set("Authorization", owner.authorization);

		assert.equal(response.status, 200);
		assert.equal(response.body.data.user.tagVisibility, "public");
	});

	void it("is updated by PATCH /users/me and rejects unknown levels", async () => {
		const owner = await createUserWithSession();

		const patched = await api()
			.patch("/users/me")
			.set("Authorization", owner.authorization)
			.send({ tagVisibility: "friends" });
		const invalid = await api()
			.patch("/users/me")
			.set("Authorization", owner.authorization)
			.send({ tagVisibility: "everyone" });
		const me = await api()
			.get("/users/me")
			.set("Authorization", owner.authorization);

		assert.equal(patched.status, 200);
		assert.equal(invalid.status, 422);
		assert.equal(invalid.body.type, "COMMON_SCHEMA_INVALID");
		assert.equal(me.body.data.user.tagVisibility, "friends");
	});

	void it("reports the tag section in the profile access map", async () => {
		const owner = await createUserWithSession();
		await setVisibility(owner.user.id, { tagVisibility: "private" });

		const visitor = await api().get(`/users/${owner.user.username}`);
		const self = await api()
			.get(`/users/${owner.user.username}`)
			.set("Authorization", owner.authorization);

		assert.equal(visitor.status, 200);
		assert.equal(visitor.body.data.access.tag, false);
		assert.equal(self.body.data.access.tag, true);
	});
});
