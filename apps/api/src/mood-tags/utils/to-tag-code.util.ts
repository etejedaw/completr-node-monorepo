import { titleToSlug } from "../../common/utils/title-to-slug.util";
import { normalizeTag } from "./normalize-tag.util";

function spellSymbolsAsWords(tag: string) {
	return tag
		.replaceAll("+", " plus ")
		.replaceAll("#", " sharp ")
		.replaceAll("/", " ");
}

export function toTagCode(rawTag: string) {
	const tag = normalizeTag(rawTag);
	const words = spellSymbolsAsWords(tag);
	return titleToSlug(words) || words.trim().replace(/\s+/g, "-") || tag;
}
