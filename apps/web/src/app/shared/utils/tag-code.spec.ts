import { hasTagCode, isReadableTag, tagCode } from "./tag-code";

describe("tagCode", () => {
	it.each([
		["c++", "c-plus-plus"],
		["C#", "c-sharp"],
		["co-op/online", "co-op-online"],
		["pixel art", "pixel-art"],
		["  Pixel - ART ", "pixel-art"],
		["Relajación", "relajacion"],
		["cine 🚬🗿", "cine"],
		["rock & roll", "rock-and-roll"],
		["100%", "100percent"],
		["日本 東京", "日本-東京"],
		["🎮/📺", "🎮-📺"],
		["+++++++++++++++", "plus-plus-plus-plus-plus-plus-plus-plus"],
		["...", "..."],
		["   ", ""]
	])("turns %j into %j like the API does", (tag, code) => {
		expect(tagCode(tag)).toBe(code);
		expect(tagCode(code)).toBe(code);
	});

	it("matches a tag by the code of the API or by the one of its text", () => {
		expect(hasTagCode({ tag: "привет", code: "privet" }, "привет")).toBe(
			true
		);
		expect(hasTagCode({ tag: "привет", code: "privet" }, "privet")).toBe(
			true
		);
		expect(hasTagCode({ tag: "cozy", code: "cozy" }, "cine")).toBe(false);
	});
});

describe("isReadableTag", () => {
	it.each(["cozy", "7", "日本", "c++", "#", "€", "🎮", "👨‍👩‍👧", "🇪🇸", "❤️"])(
		"accepts %j",
		tag => expect(isReadableTag(tag)).toBe(true)
	);

	it.each(["...", "/", "!!!", " - ", "\u200d", "\ufe0f", ""])(
		"rejects %j",
		tag => expect(isReadableTag(tag)).toBe(false)
	);
});
