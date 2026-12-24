import "./rewind-today-env.setup";

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { type Game } from "../../src/games/game.model";
import { UserGameTag } from "../../src/mood-tags/user-game-tag.model";
import { type Platform } from "../../src/platforms/platform.model";
import { type RewindTag } from "../../src/rewind/rewind.interface";
import { Rewind } from "../../src/rewind/rewind.model";
import { RewindEdition } from "../../src/rewind-editions/rewind-edition.model";
import { UserFollower } from "../../src/user-followers/user-follower.model";
import { type VisibilityLevel } from "../../src/users/constants/visibility.constants";
import { User } from "../../src/users/user.model";
import { api } from "../helpers/app.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { createGame, createPlatform } from "../helpers/factories.helper";
import { closeEdition } from "./rewind-freeze.helper";
import {
	type Account,
	addRun,
	findRewindRow,
	openRewindEdition2026,
	readRewind,
	signUpOn,
	storeRewind
} from "./rewind-generation.helper";

interface Fixture {
	owner: Account;
	visitor: Account;
	games: Record<"hades" | "celeste" | "tunic" | "older", Game>;
}

interface TagPrivacy {
	profileVisibility: VisibilityLevel;
	rewindVisibility: VisibilityLevel;
	tagVisibility: VisibilityLevel;
}

const OPEN_SECTIONS: TagPrivacy = {
	profileVisibility: "public",
	rewindVisibility: "public",
	tagVisibility: "public"
};

const OWNER_TAGS: RewindTag[] = [
	{ name: "cozy", count: 3 },
	{ name: "secret", count: 2 }
];
const VISITOR_TAGS: RewindTag[] = [{ name: "cozy", count: 2 }];
const PARALLEL_REQUESTS = 6;

let platform: Platform;

useTestDatabase(async () => {
	platform = await createPlatform();
});

beforeEach(async () => {
	await Rewind.destroy({ where: {} });
	await RewindEdition.destroy({ where: {} });
	await openRewindEdition2026();
});

function setPrivacy(owner: Account, privacy: Partial<TagPrivacy>) {
	return User.update(
		{ ...OPEN_SECTIONS, ...privacy },
		{ where: { id: owner.user.id } }
	);
}

function saveTags(account: Account, game: Game, tags: string[]) {
	return api()
		.put(`/users/me/games/${game.id}/mood-tags`)
		.set("Authorization", account.authorization)
		.send({ tags });
}

function storeTags(account: Account, game: Game, tags: string[]) {
	return UserGameTag.bulkCreate(
		tags.map(tag => ({ userId: account.user.id, gameId: game.id, tag }))
	);
}

async function seedFixture(): Promise<Fixture> {
	const [owner, visitor] = await Promise.all([
		signUpOn("2025-01-15T00:00:00.000Z"),
		signUpOn("2025-01-15T00:00:00.000Z")
	]);
	const games = {
		hades: await createGame({ title: "Hades" }),
		celeste: await createGame({ title: "Celeste" }),
		tunic: await createGame({ title: "Tunic" }),
		older: await createGame({ title: "Older" })
	};
	await addRun(owner, games.hades, platform, { finishedAt: "2026-03-10" });
	await addRun(owner, games.celeste, platform, {
		status: "abandoned",
		finishedAt: "2026-04-10"
	});
	await addRun(owner, games.tunic, platform, {
		finishedAt: "2026-05-10",
		isPublic: false
	});
	await addRun(owner, games.older, platform, { finishedAt: "2025-05-10" });
	await storeTags(owner, games.hades, ["cozy", "secret", "lonely"]);
	await storeTags(owner, games.celeste, ["cozy"]);
	await storeTags(owner, games.tunic, ["cozy", "secret"]);
	await storeTags(owner, games.older, ["cozy", "lonely"]);
	await storeTags(visitor, games.hades, ["foreign"]);
	await storeTags(visitor, games.celeste, ["foreign"]);
	await storeRewind(owner, 2026);
	await setPrivacy(owner, {});
	return { owner, visitor, games };
}

async function topTagsFor(
	fixture: Fixture,
	viewer?: Account
): Promise<RewindTag[] | null> {
	const response = await readRewind(
		fixture.owner.user.username,
		2026,
		viewer?.authorization
	).expect(200);
	return response.body.data.topTags;
}

void describe("top tags of a live Rewind", () => {
	void it("counts every closed game for the owner and only the public ones for a visitor", async () => {
		const fixture = await seedFixture();

		assert.deepEqual(await topTagsFor(fixture, fixture.owner), OWNER_TAGS);
		assert.deepEqual(
			await topTagsFor(fixture, fixture.visitor),
			VISITOR_TAGS
		);
		assert.deepEqual(await topTagsFor(fixture), VISITOR_TAGS);
	});

	void it("follows the tag section and the profile of the owner, who always sees them", async () => {
		const fixture = await seedFixture();

		for (const privacy of [
			{ tagVisibility: "private" },
			{ profileVisibility: "private" }
		] as const) {
			await setPrivacy(fixture.owner, privacy);
			assert.equal(await topTagsFor(fixture, fixture.visitor), null);
			assert.equal(await topTagsFor(fixture), null);
			assert.deepEqual(
				await topTagsFor(fixture, fixture.owner),
				OWNER_TAGS
			);
		}
	});

	void it("opens a friends-only tag section to mutual followers alone", async () => {
		const fixture = await seedFixture();
		const { owner, visitor } = fixture;
		await setPrivacy(owner, { tagVisibility: "friends" });
		await UserFollower.create({
			followerId: visitor.user.id,
			followingId: owner.user.id
		});
		const oneWay = await topTagsFor(fixture, visitor);
		await UserFollower.create({
			followerId: owner.user.id,
			followingId: visitor.user.id
		});

		assert.equal(oneWay, null);
		assert.deepEqual(await topTagsFor(fixture, visitor), VISITOR_TAGS);
		assert.equal(await topTagsFor(fixture), null);
	});

	void it("keeps one count per game when the same tags are saved many times at once", async () => {
		const fixture = await seedFixture();
		const { owner, games } = fixture;

		const saves = await Promise.all(
			Array.from({ length: PARALLEL_REQUESTS }, () =>
				saveTags(owner, games.hades, ["cozy", "COZY ", "secret"])
			)
		);

		for (const save of saves) assert.equal(save.status, 200);
		assert.deepEqual(await topTagsFor(fixture, owner), OWNER_TAGS);
	});

	void it("serves an empty list when no tag reaches two games", async () => {
		const fixture = await seedFixture();
		await UserGameTag.destroy({
			where: { userId: fixture.owner.user.id }
		});
		await storeTags(fixture.owner, fixture.games.hades, ["cozy"]);

		assert.deepEqual(await topTagsFor(fixture, fixture.owner), []);
		assert.deepEqual(await topTagsFor(fixture), []);
	});
});

void describe("top tags of a frozen Rewind", () => {
	async function frozenFixture() {
		const fixture = await seedFixture();
		await closeEdition(2026);
		await Promise.all(
			Array.from({ length: PARALLEL_REQUESTS }, () =>
				topTagsFor(fixture, fixture.owner)
			)
		);
		const row = await findRewindRow(fixture.owner, 2026);
		assert.ok(row?.snapshot);
		return { fixture, row, snapshot: row.snapshot };
	}

	void it("stores each photo's own tags and keeps them after the tags change", async () => {
		const { fixture, snapshot } = await frozenFixture();
		await UserGameTag.destroy({
			where: { userId: fixture.owner.user.id }
		});

		assert.deepEqual(snapshot.owner.topTags, OWNER_TAGS);
		assert.deepEqual(snapshot.public?.topTags, VISITOR_TAGS);
		assert.deepEqual(await topTagsFor(fixture, fixture.owner), OWNER_TAGS);
		assert.deepEqual(await topTagsFor(fixture), VISITOR_TAGS);
	});

	void it("evaluates the tag access live on the photo", async () => {
		const { fixture } = await frozenFixture();

		await setPrivacy(fixture.owner, { tagVisibility: "private" });
		const hidden = await topTagsFor(fixture, fixture.visitor);
		const owner = await topTagsFor(fixture, fixture.owner);
		await setPrivacy(fixture.owner, {});

		assert.equal(hidden, null);
		assert.deepEqual(owner, OWNER_TAGS);
		assert.deepEqual(
			await topTagsFor(fixture, fixture.visitor),
			VISITOR_TAGS
		);
	});

	void it("reads a photo frozen before the tags existed as empty without rewriting it", async () => {
		const { fixture, row } = await frozenFixture();
		const snapshot = structuredClone(row.snapshot!);
		delete snapshot.owner.topTags;
		delete snapshot.public?.topTags;
		await Rewind.update({ snapshot }, { where: { id: row.id } });

		assert.deepEqual(await topTagsFor(fixture, fixture.owner), []);
		assert.deepEqual(await topTagsFor(fixture), []);
		const stored = await findRewindRow(fixture.owner, 2026);
		assert.deepEqual(stored?.snapshot, snapshot);
	});
});
