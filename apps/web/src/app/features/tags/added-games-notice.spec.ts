import { type AddTagGamesResult } from "../../core/services/mood-tags.model";
import { addedGamesNotice } from "./added-games-notice";

function result(overrides: Partial<AddTagGamesResult>): AddTagGamesResult {
	return {
		tag: "cozy",
		code: "cozy",
		usageCount: 0,
		added: [],
		alreadyTagged: [],
		skipped: [],
		...overrides
	};
}

describe("addedGamesNotice", () => {
	it("celebrates when every game was added", () => {
		expect(addedGamesNotice(result({ added: ["a"] }))).toEqual({
			tone: "success",
			message: "Added 1 game to “cozy”."
		});
	});

	it("explains every game that was not added", () => {
		expect(
			addedGamesNotice(
				result({
					added: ["a", "b"],
					alreadyTagged: ["c"],
					skipped: [
						{ id: "d", code: "MOOD_TAGS_TOO_MANY" },
						{ id: "e", code: "MOOD_TAGS_TOO_MANY" },
						{ id: "f", code: "MOOD_TAGS_GAME_NOT_IN_LIBRARY" }
					]
				})
			)
		).toEqual({
			tone: "warning",
			message:
				"Added 2 games to “cozy”. 1 already had it. 2 skipped: they already have 10 tags. 1 skipped: no longer in your library."
		});
	});

	it("does not claim success when nothing changed", () => {
		expect(addedGamesNotice(result({ alreadyTagged: ["a"] }))).toEqual({
			tone: "info",
			message: "No games were added to “cozy”. 1 already had it."
		});
	});
});
