import { titleToSlug } from "../../common/utils/title-to-slug.util";
import { MAX_TAG_CODE_LENGTH } from "../mood-tags.constants";
import { normalizeTag } from "./normalize-tag.util";

function spellSymbolsAsWords(tag: string) {
	return tag
		.replaceAll("+", " plus ")
		.replaceAll("#", " sharp ")
		.replaceAll("/", " ");
}

function fitInCode(slug: string) {
	if (slug.length <= MAX_TAG_CODE_LENGTH) return slug;
	return slug.slice(0, MAX_TAG_CODE_LENGTH).replace(/-$/, "");
}

export function toTagCode(rawTag: string) {
	const tag = normalizeTag(rawTag);
	const words = spellSymbolsAsWords(tag);
	return (
		fitInCode(titleToSlug(words)) ||
		words.trim().replace(/\s+/g, "-") ||
		tag
	);
}
