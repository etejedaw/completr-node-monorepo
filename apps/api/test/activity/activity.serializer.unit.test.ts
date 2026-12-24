import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Activity } from "../../src/activity/activity.model";
import { activitySerializer } from "../../src/activity/activity.serializer";
import { asModel } from "../unit-helpers/as-model";

function buildActivity(overrides: Record<string, unknown> = {}) {
	return asModel<Activity>({
		id: "a-1",
		type: "backlog_completed",
		createdAt: new Date("2024-01-01"),
		metadata: null,
		User: {
			id: "u-1",
			username: "player",
			name: "Player",
			avatarUrl: null,
			role: "user",
			email: "x@y.z"
		},
		...overrides
	});
}

void describe("activitySerializer", () => {
	void it("resolves a game target", () => {
		const result = activitySerializer(
			buildActivity({
				ActivityGame: {
					Game: {
						id: "g-1",
						title: "Celeste",
						code: "celeste",
						coverUrl: "cover",
						backgroundUrl: "bg"
					}
				}
			})
		);

		assert.deepEqual(result.target, {
			type: "game",
			id: "g-1",
			name: "Celeste",
			code: "celeste",
			coverUrl: "cover",
			backgroundUrl: "bg"
		});
	});

	void it("keeps the cover of a cover-only game target", () => {
		const result = activitySerializer(
			buildActivity({
				ActivityGame: {
					Game: {
						id: "g-2",
						title: "Pentiment",
						code: "pentiment",
						coverUrl: "cover",
						backgroundUrl: null
					}
				}
			})
		);

		assert.equal(result.target?.type, "game");
		assert.deepEqual(
			{
				coverUrl: (result.target as { coverUrl?: string | null })
					.coverUrl,
				backgroundUrl: (
					result.target as { backgroundUrl?: string | null }
				).backgroundUrl
			},
			{ coverUrl: "cover", backgroundUrl: null }
		);
	});

	void it("resolves a list target", () => {
		const result = activitySerializer(
			buildActivity({
				ActivityList: { List: { id: "l-1", name: "Favs" } }
			})
		);

		assert.deepEqual(result.target, {
			type: "list",
			id: "l-1",
			name: "Favs"
		});
	});

	void it("resolves a user target using the username when the name is empty", () => {
		const result = activitySerializer(
			buildActivity({
				ActivityUser: {
					TargetUser: {
						id: "u-2",
						name: "",
						username: "friend",
						avatarUrl: null,
						role: "user"
					}
				}
			})
		);

		assert.equal(result.target?.type, "user");
		assert.equal(result.target?.name, "friend");
	});

	void it("prefers the game target over list and user targets", () => {
		const result = activitySerializer(
			buildActivity({
				ActivityGame: {
					Game: {
						id: "g-1",
						title: "Celeste",
						code: "c",
						backgroundUrl: null
					}
				},
				ActivityList: { List: { id: "l-1", name: "Favs" } }
			})
		);

		assert.equal(result.target?.type, "game");
	});

	void it("resolves a tag target with the games of its activity", () => {
		const activity = buildActivity({
			type: "games_tagged",
			ActivityTag: { id: "at-1", tag: "cozy", code: "cozy" }
		});
		const game = {
			id: "g-1",
			title: "Celeste",
			code: "celeste",
			coverUrl: null,
			backgroundUrl: null
		};

		assert.deepEqual(
			activitySerializer(
				activity,
				undefined,
				new Map([["a-1", { gamesCount: 9, games: [game] }]])
			).target,
			{
				type: "tag",
				name: "cozy",
				code: "cozy",
				gamesCount: 9,
				games: [
					{
						type: "game",
						id: "g-1",
						name: "Celeste",
						code: "celeste",
						coverUrl: null,
						backgroundUrl: null
					}
				]
			}
		);
		assert.deepEqual(activitySerializer(activity).target, {
			type: "tag",
			name: "cozy",
			code: "cozy",
			gamesCount: 0,
			games: []
		});
	});

	void it("returns a null target when no relation was loaded", () => {
		assert.equal(activitySerializer(buildActivity()).target, null);
	});

	void it("reads the metadata game and leaves it undefined otherwise", () => {
		const withMetadata = activitySerializer(
			buildActivity({
				metadata: {
					game: {
						id: "g-1",
						title: "Celeste",
						code: "celeste",
						backgroundUrl: null
					}
				}
			})
		);

		assert.deepEqual(withMetadata.game, {
			type: "game",
			id: "g-1",
			name: "Celeste",
			code: "celeste",
			coverUrl: null,
			backgroundUrl: null
		});
		assert.equal(activitySerializer(buildActivity()).game, undefined);
	});

	void it("serializes the author without private fields and tolerates a missing author", () => {
		const result = activitySerializer(buildActivity());

		assert.equal("email" in (result.user ?? {}), false);
		assert.equal(
			activitySerializer(buildActivity({ User: undefined })).user,
			null
		);
	});

	void it("marks effective premium without changing the permanent role", () => {
		const result = activitySerializer(buildActivity(), new Set(["u-1"]));

		assert.equal(result.user?.role, "user");
		assert.equal(result.user?.hasPremium, true);
	});
});
