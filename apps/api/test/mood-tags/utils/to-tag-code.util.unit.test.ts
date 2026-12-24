import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

import {
	MAX_TAG_CODE_LENGTH,
	MAX_TAG_LENGTH
} from "../../../src/mood-tags/mood-tags.constants";
import { normalizeTags } from "../../../src/mood-tags/utils/normalize-tag.util";
import { toTagCode } from "../../../src/mood-tags/utils/to-tag-code.util";

interface AddCodeMigration {
	up(queryInterface: object): Promise<void>;
}

const addCodeMigration = createRequire(__filename)(
	"../../../migrations/20261224175937-add-code-to-usergametags"
) as AddCodeMigration;

const CODE_BY_TAG = {
	"c++": "c-plus-plus",
	"C#": "c-sharp",
	"co-op/online": "co-op-online",
	"co-op / online": "co-op-online",
	"pixel art": "pixel-art",
	"pixel-art": "pixel-art",
	"  Pixel   ART ": "pixel-art",
	Relajación: "relajacion",
	"cine 🚬🗿": "cine",
	"rock & roll": "rock-and-roll",
	日本: "日本",
	"日本 東京": "日本-東京",
	"🎮": "🎮",
	"🎮/📺": "🎮-📺",
	"👨‍👩‍👧": "👨‍👩‍👧",
	"🇪🇸": "🇪🇸",
	"❤️": "❤️",
	привет: "privet",
	"...": "...",
	"/": "/",
	"!!!": "!!!"
};

const CODE_BY_LONG_TAG = {
	"+++++++++++++++": "plus-plus-plus-plus-plus-plus-plus-plus",
	"₸₸₸": "kazakhstani-tengekazakhstani-tengekazakh",
	"##############": "sharp-sharp-sharp-sharp-sharp-sharp-shar"
};

function bmpAndEmojiCharacters() {
	const ranges = [
		[0x21, 0xd7ff],
		[0xe000, 0xffff],
		[0x1f000, 0x1faff]
	] as const;
	return ranges.flatMap(([first, last]) =>
		Array.from({ length: last - first + 1 }, (_, index) =>
			String.fromCodePoint(first + index)
		)
	);
}

async function codesFilledByMigration(tags: string[]) {
	const filled = new Map<string, string>();
	const query = async (
		sql: string,
		options?: { bind?: [string[], string[]] }
	) => {
		if (sql.startsWith("SELECT")) return tags.map(tag => ({ tag }));
		options?.bind?.[0].forEach((tag, index) =>
			filled.set(tag, options.bind![1][index]!)
		);
		return [];
	};
	const transaction = (run: (transaction: object) => Promise<void>) =>
		run({});
	await addCodeMigration.up({ sequelize: { query, transaction } });
	return filled;
}

void describe("toTagCode", () => {
	void it("turns every kind of tag into its slug", () => {
		for (const [tag, code] of Object.entries(CODE_BY_TAG))
			assert.equal(toTagCode(tag), code, tag);
	});

	void it("leaves a code unchanged, so links and stored codes always meet", () => {
		for (const code of Object.values(CODE_BY_TAG))
			assert.equal(toTagCode(code), code, code);
	});

	void it("returns an empty code only for a blank tag", () => {
		assert.equal(toTagCode("   "), "");
	});

	void it("cuts a long code at 40 characters without a trailing dash", () => {
		for (const [tag, code] of Object.entries(CODE_BY_LONG_TAG)) {
			assert.equal(toTagCode(tag), code, tag);
			assert.ok(code.length <= MAX_TAG_CODE_LENGTH, tag);
			assert.equal(toTagCode(code), code, code);
		}
	});

	void it("fits in the column whatever character fills the tag", () => {
		for (const character of bmpAndEmojiCharacters()) {
			const [storedTag] = normalizeTags([
				character.repeat(Math.floor(MAX_TAG_LENGTH / character.length))
			]);
			if (!storedTag) continue;
			assert.ok(
				toTagCode(storedTag).length <= MAX_TAG_CODE_LENGTH,
				character
			);
		}
	});
});

void describe("add-code-to-usergametags migration", () => {
	void it("fills existing rows with the same code the app writes", async () => {
		const tags = [
			...Object.keys(CODE_BY_TAG),
			...Object.keys(CODE_BY_LONG_TAG),
			...bmpAndEmojiCharacters().map(character => `a${character}b`)
		];

		const filled = await codesFilledByMigration(tags);

		assert.equal(filled.size, tags.length);
		for (const [tag, code] of filled) assert.equal(code, toTagCode(tag));
	});
});
