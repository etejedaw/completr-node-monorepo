import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isReadableTag } from "../../../src/mood-tags/utils/is-readable-tag.util";

void describe("isReadableTag", () => {
	void it("accepts letters, numbers, spelled symbols and any emoji", () => {
		for (const tag of [
			"cozy",
			"7",
			"日本",
			"привет",
			"c++",
			"#",
			"100%",
			"🎮",
			"👨‍👩‍👧",
			"🏳️‍🌈",
			"🇪🇸",
			"❤️",
			"👍🏽",
			"*️⃣"
		])
			assert.equal(isReadableTag(tag), true, tag);
	});

	void it("rejects punctuation and invisible characters", () => {
		for (const tag of [
			"...",
			"/",
			"!!!",
			"-",
			"_",
			"¿?",
			"。",
			"\u200d",
			"\ufe0f",
			"\u200b"
		])
			assert.equal(isReadableTag(tag), false, JSON.stringify(tag));
	});
});
