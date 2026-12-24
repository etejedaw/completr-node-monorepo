import { type CommunityTag } from "../../../../core/services/mood-tags.model";
import { tagCode } from "../../../../shared/utils/tag-code";
import { buildGameTagChips } from "./game-tag-chips";

function communityTag(
	tag: string,
	players: number,
	mine = false
): CommunityTag {
	return {
		tag,
		code: tagCode(tag),
		players,
		mine,
		myTags: mine ? [tag] : [],
		myVersion: mine ? tag : null
	};
}

function mine(...tags: string[]) {
	return tags.map(tag => ({ tag, code: tagCode(tag) }));
}

describe("buildGameTagChips", () => {
	const community = [
		communityTag("relaxing", 4),
		communityTag("cozy", 2, true)
	];

	it("adds one player when I vote and removes mine when I take it back", () => {
		expect(
			buildGameTagChips(community, mine("relaxing"), new Set())
		).toEqual([
			{ tag: "relaxing", code: "relaxing", players: 5, mine: true },
			{ tag: "cozy", code: "cozy", players: 1, mine: false }
		]);
	});

	it("appends a brand new tag of mine with one player", () => {
		expect(
			buildGameTagChips(community, mine("cozy", "new one"), new Set())
		).toEqual([
			{ tag: "relaxing", code: "relaxing", players: 4, mine: false },
			{ tag: "cozy", code: "cozy", players: 2, mine: true },
			{ tag: "new one", code: "new-one", players: 1, mine: true }
		]);
	});

	it("shows my own version and counts me once when I use two versions", () => {
		expect(
			buildGameTagChips(
				[communityTag("cine", 3)],
				mine("cine 🚬🗿", "cine!!"),
				new Set()
			)
		).toEqual([{ tag: "cine 🚬🗿", code: "cine", players: 4, mine: true }]);
	});

	it("hides a tag left with nobody unless I touched it in this visit", () => {
		const solo = [communityTag("podcast", 1, true)];

		expect(buildGameTagChips(solo, [], new Set())).toEqual([]);
		expect(buildGameTagChips(solo, [], new Set(["podcast"]))).toEqual([
			{ tag: "podcast", code: "podcast", players: 0, mine: false }
		]);
	});

	it("never shows a negative count when the server count lags behind", () => {
		const stale = [communityTag("odd", 0, true)];

		expect(buildGameTagChips(stale, [], new Set(["odd"]))).toEqual([
			{ tag: "odd", code: "odd", players: 0, mine: false }
		]);
	});
});
