import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { MoodTagMeta } from "../../src/mood-tags/mood-tag-meta.model";
import { toTagCode } from "../../src/mood-tags/utils/to-tag-code.util";
import { UserFollower } from "../../src/user-followers/user-follower.model";
import { User } from "../../src/users/user.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createBacklog,
	createGame,
	createGameScore,
	createGameTags,
	createGameTime,
	createPlatform,
	createScoreSource,
	createShelfEntries,
	createUser
} from "../helpers/factories.helper";

useTestDatabase(async () => {
	await createScoreSource({ code: "completr", scale: 5 });
});

const DESCRIPTION = "For rainy sundays";

interface FavoriteTag {
	tag: string;
	code: string;
}

function uniqueTag(label: string) {
	return `${label.slice(0, 8)} ${randomUUID().slice(0, 6)}`;
}

async function createFavorite(
	userId: string,
	label = "cozy",
	overrides: Partial<{ icon: string; color: string }> = {}
): Promise<FavoriteTag> {
	const tag = uniqueTag(label);
	const code = toTagCode(tag);
	await MoodTagMeta.create({
		userId,
		tag,
		code,
		description: DESCRIPTION,
		favoriteOrder: 0,
		...overrides
	});
	return { tag, code };
}

async function createTaggedGames(
	userId: string,
	tag: string,
	titles: string[]
) {
	const games = await Promise.all(titles.map(title => createGame({ title })));
	await Promise.all(
		games.map(game => createGameTags(userId, game.id, [tag]))
	);
	return games;
}

function requestGames(
	username: string,
	code: string,
	{ viewer, query = "" }: { viewer?: Account; query?: string } = {}
) {
	const request = api().get(
		`/users/${username}/tags/${encodeURIComponent(code)}/games${query}`
	);
	return viewer
		? request.set("Authorization", viewer.authorization)
		: request;
}

function titlesOf(response: {
	body: { data: { games: { title: string }[] } };
}) {
	return response.body.data.games.map(game => game.title);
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

void describe("GET /users/:username/tags/:code/games", () => {
	void it("shows an anonymous visitor the tag with its description and the games of that user only", async () => {
		const owner = await createUser();
		const other = await createUser();
		const { tag, code } = await createFavorite(owner.id, "cozy", {
			icon: "bolt",
			color: "rose"
		});
		const [game] = await createTaggedGames(owner.id, tag, ["Mine"]);
		await createTaggedGames(other.id, tag, ["Theirs"]);
		await createGameScore(game!.id, "completr", 4);
		await createGameTime(game!.id, "completr", 10);

		const response = await requestGames(owner.username, code);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body, {
			data: {
				tag,
				code,
				icon: "bolt",
				color: "rose",
				description: DESCRIPTION,
				total: 1,
				games: [
					{
						id: game!.id,
						code: game!.code,
						title: "Mine",
						coverUrl: null,
						backgroundUrl: null,
						ratio: 8
					}
				]
			}
		});
	});

	void it("opens a favorite without games and finds it by its name", async () => {
		const owner = await createUser();
		const { tag, code } = await createFavorite(owner.id);

		const response = await requestGames(owner.username, tag.toUpperCase());

		assert.equal(response.status, 200);
		assert.equal(response.body.data.code, code);
		assert.equal(response.body.data.total, 0);
		assert.deepEqual(response.body.data.games, []);
	});

	void it("answers the same 404 for a tag that is not a favorite and one that does not exist, also to the owner", async () => {
		const owner = await createUserWithSession();
		const hidden = uniqueTag("hidden");
		await createTaggedGames(owner.user.id, hidden, ["Secret"]);
		const described = uniqueTag("noted");
		await MoodTagMeta.create({
			userId: owner.user.id,
			tag: described,
			code: toTagCode(described),
			description: DESCRIPTION
		});

		for (const viewer of [undefined, owner]) {
			const responses = await Promise.all(
				[hidden, described, uniqueTag("missing"), "' OR 1=1 --"].map(
					name =>
						requestGames(owner.user.username, toTagCode(name), {
							viewer
						})
				)
			);
			for (const { status, body } of responses) {
				assert.equal(status, 404);
				assert.equal(body.type, "MOOD_TAGS_TAG_NOT_FOUND");
				assert.equal(body.title, responses[0]!.body.title);
			}
		}
	});

	void it("does not open the favorite of another user", async () => {
		const owner = await createUser();
		const other = await createUser();
		const { code } = await createFavorite(owner.id);

		const response = await requestGames(other.username, code);

		assert.equal(response.status, 404);
		assert.equal(response.body.type, "MOOD_TAGS_TAG_NOT_FOUND");
	});

	void it("stops answering once the tag leaves the favorites", async () => {
		const owner = await createUserWithSession();
		const { code } = await createFavorite(owner.user.id);
		await requestGames(owner.user.username, code).expect(200);

		await api()
			.put("/users/me/mood-tags/favorites")
			.set("Authorization", owner.authorization)
			.send({ tags: [] })
			.expect(200);

		await requestGames(owner.user.username, code).expect(404);
	});

	void it("follows the profile and tag levels for visitors, strangers, friends and the owner", async () => {
		const [owner, friend, stranger] = await Promise.all([
			createUserWithSession(),
			createUserWithSession(),
			createUserWithSession()
		]);
		await makeMutual(owner, friend);
		const { code } = await createFavorite(owner.user.id);
		const viewers = [undefined, stranger, friend, owner];
		const cases = [
			{
				profile: "public",
				tag: "public",
				expected: [200, 200, 200, 200]
			},
			{
				profile: "public",
				tag: "friends",
				expected: [403, 403, 200, 200]
			},
			{
				profile: "public",
				tag: "private",
				expected: [403, 403, 403, 200]
			},
			{
				profile: "friends",
				tag: "public",
				expected: [403, 403, 200, 200]
			},
			{
				profile: "private",
				tag: "public",
				expected: [403, 403, 403, 200]
			}
		];

		for (const { profile, tag, expected } of cases) {
			await setVisibility(owner.user.id, {
				profileVisibility: profile,
				tagVisibility: tag
			});
			const responses = await Promise.all(
				viewers.map(viewer =>
					requestGames(owner.user.username, code, { viewer })
				)
			);
			assert.deepEqual(
				responses.map(response => response.status),
				expected,
				`${profile}/${tag}`
			);
			for (const { status, body } of responses)
				if (status === 403) assert.equal(body.type, "USER_PRIVATE");
		}
	});

	void it("hides whether a tag exists when the section is private", async () => {
		const owner = await createUser();
		const { code } = await createFavorite(owner.id);
		await setVisibility(owner.id, { tagVisibility: "private" });

		const existing = await requestGames(owner.username, code);
		const missing = await requestGames(owner.username, "missing");

		assert.equal(existing.status, 403);
		assert.equal(missing.status, 403);
	});

	void it("answers 404 for an unknown or deactivated user", async () => {
		const deactivated = await createUser({ isActive: false });
		const { code } = await createFavorite(deactivated.id);

		for (const username of ["nobody_tag_games", deactivated.username]) {
			const response = await requestGames(username, code);
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "USER_NOT_FOUND");
		}
	});

	void it("leaves games the owner only has in private out of the list and the total for everyone else", async () => {
		const [owner, friend] = await Promise.all([
			createUserWithSession(),
			createUserWithSession()
		]);
		await makeMutual(owner, friend);
		const ownerId = owner.user.id;
		const platform = await createPlatform();
		const { tag, code } = await createFavorite(ownerId);
		const [privateRun, privateCopy, mixedRuns, mixedCopy, , publicRun] =
			await createTaggedGames(ownerId, tag, [
				"A private run",
				"B private copy",
				"C private and public runs",
				"D private run, public copy",
				"E outside the library",
				"F public run"
			]);
		const addRun = async (gameId: string, isPublic: boolean) => {
			const run = await createBacklog(ownerId, gameId, platform.id);
			await run.update({ isPublic });
		};
		const addCopy = async (gameId: string, isPublic: boolean) => {
			const [copy] = await createShelfEntries(
				ownerId,
				gameId,
				platform.id,
				1
			);
			await copy!.update({ isPublic });
		};
		await addRun(privateRun!.id, false);
		await addCopy(privateCopy!.id, false);
		await addRun(mixedRuns!.id, false);
		await addRun(mixedRuns!.id, true);
		await addRun(mixedCopy!.id, false);
		await addCopy(mixedCopy!.id, true);
		await addRun(publicRun!.id, true);

		const visible = [
			"C private and public runs",
			"D private run, public copy",
			"E outside the library",
			"F public run"
		];
		for (const viewer of [undefined, friend]) {
			const response = await requestGames(owner.user.username, code, {
				viewer
			});
			assert.deepEqual(titlesOf(response), visible);
			assert.equal(response.body.data.total, visible.length);
		}
		const asOwner = await requestGames(owner.user.username, code, {
			viewer: owner
		});
		assert.equal(asOwner.body.data.total, 6);
		assert.equal(asOwner.body.data.games.length, 6);
	});

	void it("keeps inactive games in the list and the total", async () => {
		const owner = await createUser();
		const { tag, code } = await createFavorite(owner.id);
		const [, inactive] = await createTaggedGames(owner.id, tag, [
			"Active",
			"Inactive"
		]);
		await inactive!.update({ isActive: false });

		const response = await requestGames(owner.username, code);

		assert.deepEqual(titlesOf(response), ["Active", "Inactive"]);
		assert.equal(response.body.data.total, 2);
	});

	void it("paginates only over visible games, even with pages requested out of order", async () => {
		const owner = await createUser();
		const platform = await createPlatform();
		const { tag, code } = await createFavorite(owner.id);
		const [, hidden] = await createTaggedGames(owner.id, tag, [
			"A",
			"B hidden",
			"C",
			"D",
			"E",
			"F"
		]);
		const run = await createBacklog(owner.id, hidden!.id, platform.id);
		await run.update({ isPublic: false });

		const [last, first, middle, repeated, beyond] = await Promise.all(
			[4, 0, 2, 0, 600].map(offset =>
				requestGames(owner.username, code, {
					query: `?limit=2&offset=${offset}`
				})
			)
		);

		assert.deepEqual([first!, middle!, last!].flatMap(titlesOf), [
			"A",
			"C",
			"D",
			"E",
			"F"
		]);
		assert.deepEqual(repeated!.body, first!.body);
		assert.deepEqual(titlesOf(beyond!), []);
		for (const page of [first, middle, last, beyond])
			assert.equal(page!.body.data.total, 5);
	});

	void it("rejects garbage parameters with 422 COMMON_SCHEMA_INVALID", async () => {
		const owner = await createUser();
		const { code } = await createFavorite(owner.id);
		const queries = [
			"?limit=0",
			"?limit=49",
			"?limit=abc",
			"?limit=2&limit=3",
			"?offset=-1",
			"?offset=1.5",
			"?page=2"
		];

		for (const query of queries) {
			const response = await requestGames(owner.username, code, {
				query
			});
			assert.equal(response.status, 422, query);
			assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
		}
		await requestGames(owner.username, "x".repeat(41)).expect(422);
	});
});

void describe("Tag descriptions outside the page of their owner", () => {
	void it("never reach the community endpoints or the favorites list", async () => {
		const [owner, second] = await Promise.all([
			createUserWithSession(),
			createUser()
		]);
		const { tag, code } = await createFavorite(owner.user.id);
		const [game] = await createTaggedGames(owner.user.id, tag, ["Shared"]);
		await createGameTags(second.id, game!.id, [tag]);
		const paths = [
			`/tags/${code}/games`,
			"/tags/popular?limit=50",
			`/tags/search?search=${code}`,
			`/games/${game!.id}/tags`,
			`/users/${owner.user.username}/tags`,
			`/users/${owner.user.username}`
		];

		for (const path of paths) {
			const responses = [
				await api().get(path),
				await api().get(path).set("Authorization", owner.authorization)
			];
			for (const response of responses) {
				assert.equal(response.status, 200, path);
				const body = JSON.stringify(response.body);
				assert.equal(body.includes(DESCRIPTION), false, path);
			}
		}
		const community = await api().get(paths[0]!);
		assert.equal(community.body.data.total, 1);
		assert.equal("description" in community.body.data, false);
	});
});
