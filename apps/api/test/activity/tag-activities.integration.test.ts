import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { Activity } from "../../src/activity/activity.model";
import {
	existsByGameId,
	getFeed as findFeed
} from "../../src/activity/activity.service";
import {
	deleteTagActivities,
	findTaggedGamesByActivity,
	recordGamesTagged,
	removeGamesTagged,
	renameTagActivities
} from "../../src/activity/services/tag-activities.service";
import { ActivityTag } from "../../src/activity/targets/activity-tag.model";
import { ActivityTagGame } from "../../src/activity/targets/activity-tag-game.model";
import { Backlog } from "../../src/backlog/backlog.model";
import { sequelize } from "../../src/database/sequelize.database";
import { GameShelf } from "../../src/game-shelf/game-shelf.model";
import { UserGameTag } from "../../src/mood-tags/user-game-tag.model";
import { toTagCode } from "../../src/mood-tags/utils/to-tag-code.util";
import { UserFollower } from "../../src/user-followers/user-follower.model";
import { User } from "../../src/users/user.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { eventually } from "../helpers/eventually.helper";
import { createGame, createPlatform } from "../helpers/factories.helper";
import { countQueries } from "../helpers/query-counter.helper";

useTestDatabase();

interface TagTarget {
	type: string;
	name: string;
	code: string;
	gamesCount: number;
	games: { id: string; type: string; name: string; code: string }[];
}

interface TagEntry {
	id: string;
	type: string;
	target: TagTarget;
}

const COZY = { tag: "cozy", code: "cozy" };
const SETTLE_MS = 150;

function settle() {
	return new Promise(resolve => setTimeout(resolve, SETTLE_MS));
}

function createGames(count: number) {
	return Promise.all(Array.from({ length: count }, () => createGame()));
}

function idsOf(records: { id: string }[]) {
	return records.map(({ id }) => id);
}

async function putTag(owner: Account, gameIds: string[], tag = "cozy") {
	await UserGameTag.bulkCreate(
		gameIds.map(gameId => ({
			userId: owner.user.id,
			gameId,
			tag,
			code: toTagCode(tag)
		})),
		{ ignoreDuplicates: true }
	);
}

async function takeTag(owner: Account, gameIds: string[], tag = "cozy") {
	await UserGameTag.destroy({
		where: { userId: owner.user.id, gameId: gameIds, tag }
	});
}

async function storedEntries(owner: Account) {
	const activityTags = await ActivityTag.findAll({
		include: [
			{
				model: Activity,
				where: { userId: owner.user.id },
				required: true
			},
			{ model: ActivityTagGame }
		],
		order: [[Activity, "createdAt", "ASC"]]
	});
	return activityTags.map(activityTag => ({
		activityId: activityTag.activityId,
		tag: activityTag.tag,
		code: activityTag.code,
		gameIds: (activityTag.ActivityTagGames ?? [])
			.map(({ gameId }) => gameId)
			.sort()
	}));
}

async function expectStoredGames(owner: Account, expected: string[][]) {
	await eventually(async () => {
		const entries = await storedEntries(owner);
		assert.deepEqual(
			entries.map(({ gameIds }) => gameIds),
			expected.map(gameIds => [...gameIds].sort())
		);
	});
}

async function tagGames(owner: Account, gameIds: string[], reference = COZY) {
	await putTag(owner, gameIds, reference.tag);
	recordGamesTagged(owner.user.id, reference, gameIds);
	await eventually(async () => {
		const stored = (await storedEntries(owner))
			.filter(({ tag }) => tag === reference.tag)
			.flatMap(entry => entry.gameIds);
		assert.ok(gameIds.every(gameId => stored.includes(gameId)));
	});
}

async function ageEntries(owner: Account, minutes: number) {
	await Activity.update(
		{ createdAt: new Date(Date.now() - minutes * 60 * 1000) },
		{ where: { userId: owner.user.id }, silent: true }
	);
}

async function getFeed(viewer: Account, query: Record<string, unknown> = {}) {
	const response = await api()
		.get("/feed")
		.query(query)
		.set("Authorization", viewer.authorization)
		.expect(200);
	return response.body.data as { activities: TagEntry[]; total: number };
}

async function getProfileEntries(owner: Account, viewer?: Account) {
	const request = api().get(`/users/${owner.user.username}`);
	if (viewer) void request.set("Authorization", viewer.authorization);
	const response = await request.expect(200);
	return response.body.data.recentActivity as TagEntry[];
}

async function followerOf(owner: Account) {
	const viewer = await createUserWithSession();
	await UserFollower.create({
		followerId: viewer.user.id,
		followingId: owner.user.id
	});
	return viewer;
}

async function addRun(owner: Account, gameId: string, isPublic: boolean) {
	const platform = await createPlatform();
	await Backlog.create({
		userId: owner.user.id,
		gameId,
		platformId: platform.id,
		status: "not_started",
		score: 4,
		duration: 10,
		isPublic
	});
}

async function addCopy(owner: Account, gameId: string, isPublic: boolean) {
	const platform = await createPlatform();
	await GameShelf.create({
		userId: owner.user.id,
		gameId,
		platformId: platform.id,
		isPublic
	});
}

void describe("recordGamesTagged", () => {
	void it("groups every game of one request in a single entry", async () => {
		const owner = await createUserWithSession();
		const gameIds = idsOf(await createGames(3));

		await tagGames(owner, gameIds);

		const entries = await storedEntries(owner);
		assert.equal(entries.length, 1);
		assert.equal(entries[0]!.tag, "cozy");
		assert.equal(entries[0]!.code, "cozy");
		assert.deepEqual(entries[0]!.gameIds, [...gameIds].sort());
	});

	void it("adds later games to the entry of the last 60 minutes and opens another one after that", async () => {
		const owner = await createUserWithSession();
		const [first, second, third] = idsOf(await createGames(3));

		await tagGames(owner, [first!]);
		await ageEntries(owner, 59);
		await tagGames(owner, [second!]);
		await expectStoredGames(owner, [[first!, second!]]);

		await ageEntries(owner, 61);
		await tagGames(owner, [third!]);
		await expectStoredGames(owner, [[first!, second!], [third!]]);
	});

	void it("keeps one entry per tag", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);

		await tagGames(owner, [game!.id]);
		await tagGames(owner, [game!.id], { tag: "co-op", code: "co-op" });

		assert.equal((await storedEntries(owner)).length, 2);
	});

	void it("creates one entry from simultaneous requests, repeated games included", async () => {
		const owner = await createUserWithSession();
		const gameIds = idsOf(await createGames(5));
		await putTag(owner, gameIds);

		for (const gameId of gameIds) {
			recordGamesTagged(owner.user.id, COZY, [gameId, gameId]);
			recordGamesTagged(owner.user.id, COZY, gameIds);
		}
		await settle();

		await expectStoredGames(owner, [gameIds]);
	});

	void it("does not repeat a game that an older entry of the same tag already shows", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);
		await ageEntries(owner, 24 * 60);

		recordGamesTagged(owner.user.id, COZY, [game!.id]);
		await settle();

		await expectStoredGames(owner, [[game!.id]]);
	});

	void it("records nothing for an empty selection nor for a tag that is already gone", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);

		recordGamesTagged(owner.user.id, COZY, []);
		recordGamesTagged(owner.user.id, COZY, [game!.id]);
		await settle();

		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			0
		);
	});

	void it("does not throw for a game that does not exist and leaves nothing behind", async () => {
		const owner = await createUserWithSession();

		assert.doesNotThrow(() =>
			recordGamesTagged(owner.user.id, COZY, [randomUUID()])
		);
		await settle();

		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			0
		);
	});
});

void describe("removeGamesTagged", () => {
	void it("takes the game out of every entry of the tag and deletes the entry left empty", async () => {
		const owner = await createUserWithSession();
		const [first, second] = idsOf(await createGames(2));
		await tagGames(owner, [first!, second!]);
		await tagGames(owner, [first!], { tag: "short", code: "short" });

		await takeTag(owner, [first!]);
		removeGamesTagged(owner.user.id, "cozy", [first!]);
		await expectStoredGames(owner, [[second!], [first!]]);

		await takeTag(owner, [second!]);
		removeGamesTagged(owner.user.id, "cozy", [second!]);
		await expectStoredGames(owner, [[first!]]);
		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			1
		);
	});

	void it("leaves one entry after taking the tag off and putting it back again and again", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);

		for (let round = 0; round < 4; round++) {
			await takeTag(owner, [game!.id]);
			removeGamesTagged(owner.user.id, "cozy", [game!.id]);
			await putTag(owner, [game!.id]);
			recordGamesTagged(owner.user.id, COZY, [game!.id]);
		}
		await settle();

		await expectStoredGames(owner, [[game!.id]]);
	});

	void it("follows the current tags when the writes arrive out of order", async () => {
		const owner = await createUserWithSession();
		const [kept, dropped] = idsOf(await createGames(2));
		await tagGames(owner, [kept!, dropped!]);
		await takeTag(owner, [dropped!]);

		removeGamesTagged(owner.user.id, "cozy", [dropped!]);
		recordGamesTagged(owner.user.id, COZY, [dropped!]);
		removeGamesTagged(owner.user.id, "cozy", [kept!]);
		await settle();

		await expectStoredGames(owner, [[kept!]]);
	});

	void it("does not touch the entries of another user", async () => {
		const [owner, other] = await Promise.all([
			createUserWithSession(),
			createUserWithSession()
		]);
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);
		await tagGames(other, [game!.id]);

		await takeTag(owner, [game!.id]);
		removeGamesTagged(owner.user.id, "cozy", [game!.id]);

		await expectStoredGames(owner, []);
		await expectStoredGames(other, [[game!.id]]);
	});
});

void describe("renameTagActivities and deleteTagActivities", () => {
	void it("replaces the old name everywhere and only for its owner", async () => {
		const [owner, other] = await Promise.all([
			createUserWithSession(),
			createUserWithSession()
		]);
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);
		await tagGames(other, [game!.id]);

		await sequelize.transaction(transaction =>
			renameTagActivities(
				owner.user.id,
				"cozy",
				{ tag: "warm & cozy", code: "warm-cozy" },
				transaction
			)
		);

		const [entry] = await storedEntries(owner);
		assert.equal(entry!.tag, "warm & cozy");
		assert.equal(entry!.code, "warm-cozy");
		assert.equal((await storedEntries(other))[0]!.tag, "cozy");
	});

	void it("does not bring the old name back when a record is waiting for the rename", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);
		await putTag(owner, [game!.id]);

		await sequelize.transaction(async transaction => {
			await UserGameTag.update(
				{ tag: "warm", code: "warm" },
				{ where: { userId: owner.user.id, tag: "cozy" }, transaction }
			);
			await renameTagActivities(
				owner.user.id,
				"cozy",
				{ tag: "warm", code: "warm" },
				transaction
			);
			recordGamesTagged(owner.user.id, COZY, [game!.id]);
			await settle();
		});
		await settle();

		assert.deepEqual(await storedEntries(owner), []);
	});

	void it("undoes the rename when the caller rolls back", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);

		await assert.rejects(
			sequelize.transaction(async transaction => {
				await renameTagActivities(
					owner.user.id,
					"cozy",
					{ tag: "warm", code: "warm" },
					transaction
				);
				throw new Error("rollback");
			})
		);

		assert.equal((await storedEntries(owner))[0]!.tag, "cozy");
	});

	void it("deletes the entries of the tag and keeps the rest", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);
		await tagGames(owner, [game!.id], { tag: "short", code: "short" });

		for (let attempt = 0; attempt < 2; attempt++)
			await sequelize.transaction(transaction =>
				deleteTagActivities(owner.user.id, "cozy", transaction)
			);

		const entries = await storedEntries(owner);
		assert.deepEqual(
			entries.map(({ tag }) => tag),
			["short"]
		);
		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			1
		);
	});
});

void describe("reading tag activities", () => {
	void it("answers the tag with its count and the latest games up to the limit", async () => {
		const owner = await createUserWithSession();
		const viewer = await followerOf(owner);
		const games = await createGames(8);
		await tagGames(owner, idsOf(games));

		const { activities, total } = await getFeed(viewer);

		assert.equal(total, 1);
		assert.equal(activities[0]!.type, "games_tagged");
		const { target } = activities[0]!;
		assert.equal(target.type, "tag");
		assert.equal(target.name, "cozy");
		assert.equal(target.code, "cozy");
		assert.equal(target.gamesCount, 8);
		assert.deepEqual(
			idsOf(target.games),
			idsOf(games).reverse().slice(0, 5)
		);
		assert.deepEqual(Object.keys(target.games[0]!).sort(), [
			"backgroundUrl",
			"code",
			"coverUrl",
			"id",
			"name",
			"type"
		]);
		assert.deepEqual(
			(await getProfileEntries(owner, viewer))[0]!.target,
			target
		);
	});

	void it("follows the tag section in the feed, its total and the profile", async () => {
		const owner = await createUserWithSession();
		const viewer = await followerOf(owner);
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);

		await User.update(
			{ tagVisibility: "private" },
			{ where: { id: owner.user.id } }
		);
		assert.deepEqual(await getFeed(viewer), { activities: [], total: 0 });
		assert.deepEqual(await getProfileEntries(owner, viewer), []);
		assert.deepEqual(await getProfileEntries(owner), []);
		assert.equal((await getFeed(owner)).total, 1);
		assert.equal((await getProfileEntries(owner, owner)).length, 1);

		await User.update(
			{ tagVisibility: "friends" },
			{ where: { id: owner.user.id } }
		);
		assert.equal((await getFeed(viewer)).total, 0);
		await UserFollower.create({
			followerId: owner.user.id,
			followingId: viewer.user.id
		});
		assert.equal((await getFeed(viewer)).total, 1);
		assert.equal((await getProfileEntries(owner, viewer)).length, 1);
		assert.deepEqual(await getProfileEntries(owner), []);
	});

	void it("leaves out the games that are only private in the library", async () => {
		const owner = await createUserWithSession();
		const viewer = await followerOf(owner);
		const games = idsOf(await createGames(6));
		const [
			notInLibrary,
			privateRun,
			privateCopy,
			privateRunPublicCopy,
			mixedRuns,
			allPrivate
		] = games as [string, string, string, string, string, string];
		await addRun(owner, privateRun, false);
		await addCopy(owner, privateCopy, false);
		await addRun(owner, privateRunPublicCopy, false);
		await addCopy(owner, privateRunPublicCopy, true);
		await addRun(owner, mixedRuns, false);
		await addRun(owner, mixedRuns, true);
		await addRun(owner, allPrivate, false);
		await addCopy(owner, allPrivate, false);
		await addRun(viewer, privateRun, true);
		await tagGames(owner, games);

		const visible = [notInLibrary, privateRunPublicCopy, mixedRuns].sort();
		const seenByVisitors = [
			(await getFeed(viewer)).activities[0]!,
			(await getProfileEntries(owner, viewer))[0]!,
			(await getProfileEntries(owner))[0]!
		];
		for (const { target } of seenByVisitors) {
			assert.equal(target.gamesCount, 3);
			assert.deepEqual(idsOf(target.games).sort(), visible);
		}
		assert.equal(
			(await getFeed(owner)).activities[0]!.target.gamesCount,
			6
		);
	});

	void it("hides the entry, its total and its page slot when no game is visible", async () => {
		const owner = await createUserWithSession();
		const viewer = await followerOf(owner);
		const [hidden, shown] = idsOf(await createGames(2));
		await addRun(owner, hidden!, false);
		await tagGames(owner, [shown!]);
		await tagGames(owner, [hidden!], { tag: "secret", code: "secret" });

		const page = await getFeed(viewer, { limit: 1 });

		assert.equal(page.total, 1);
		assert.equal(page.activities[0]!.target.name, "cozy");
		assert.equal((await getProfileEntries(owner, viewer)).length, 1);
		assert.equal((await getFeed(owner)).total, 2);

		await Backlog.update(
			{ isPublic: true },
			{ where: { userId: owner.user.id } }
		);
		assert.equal((await getFeed(viewer)).total, 2);
	});

	void it("runs the same number of queries for one entry and for many", async () => {
		const owner = await createUserWithSession();
		const viewer = await followerOf(owner);
		const gameIds = idsOf(await createGames(3));
		await tagGames(owner, gameIds);
		const readFeed = async () => {
			const { rows } = await findFeed(viewer.user.id);
			await findTaggedGamesByActivity(rows, viewer.user.id);
		};
		const withOneEntry = await countQueries(readFeed);

		for (const tag of ["a", "b", "c", "d"])
			await tagGames(owner, gameIds, { tag, code: tag });
		const withFiveEntries = await countQueries(readFeed);

		assert.equal(withFiveEntries, withOneEntry);
	});

	void it("belongs to the games category and to its own type filter", async () => {
		const owner = await createUserWithSession("premium");
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);

		assert.equal((await getFeed(owner, { category: "games" })).total, 1);
		assert.equal(
			(await getFeed(owner, { types: "games_tagged" })).total,
			1
		);
		assert.equal((await getFeed(owner, { category: "lists" })).total, 0);
	});
});

void describe("what a tag activity points at", () => {
	void it("keeps a tagged game from being deleted while the entry exists", async () => {
		const owner = await createUserWithSession();
		const [game] = await createGames(1);
		assert.equal(await existsByGameId(game!.id), false);
		await tagGames(owner, [game!.id]);

		assert.equal(await existsByGameId(game!.id), true);
	});

	void it("disappears with the account and when its owner deletes it", async () => {
		const [owner, leaving] = await Promise.all([
			createUserWithSession(),
			createUserWithSession()
		]);
		const [game] = await createGames(1);
		await tagGames(owner, [game!.id]);
		await tagGames(leaving, [game!.id]);

		await User.destroy({ where: { id: leaving.user.id } });
		const [entry] = await storedEntries(owner);
		assert.equal(
			await ActivityTagGame.count({ where: { gameId: game!.id } }),
			1
		);

		await api()
			.delete(`/feed/${entry!.activityId}`)
			.set("Authorization", owner.authorization)
			.expect(204);
		assert.equal(await existsByGameId(game!.id), false);
	});
});
