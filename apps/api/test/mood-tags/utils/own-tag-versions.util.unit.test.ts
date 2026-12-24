import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ownTagVersionByCode } from "../../../src/mood-tags/utils/own-tag-versions.util";

function ownTag(tag: string, usageCount: number) {
	return {
		tag,
		usageCount,
		description: null,
		favoriteOrder: null,
		icon: null,
		color: null
	};
}

void describe("ownTagVersionByCode", () => {
	void it("keeps the most used version of each code", () => {
		const versions = ownTagVersionByCode([
			ownTag("cine", 1),
			ownTag("cine 🚬🗿", 4),
			ownTag("pixel-art", 0)
		]);

		assert.deepEqual(
			[...versions],
			[
				["cine", "cine 🚬🗿"],
				["pixel-art", "pixel-art"]
			]
		);
	});

	void it("breaks a tie with the shortest version and then alphabetically", () => {
		const versions = ownTagVersionByCode([
			ownTag("pixel-art", 2),
			ownTag("pixel art", 2),
			ownTag("cine!!", 2),
			ownTag("cine", 2)
		]);

		assert.equal(versions.get("cine"), "cine");
		assert.equal(versions.get("pixel-art"), "pixel art");
	});
});
