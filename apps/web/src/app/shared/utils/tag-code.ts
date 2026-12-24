import { MAX_TAG_CODE_LENGTH } from "../constants/mood-tags";
import { normalizeTag } from "./normalize-tag";
import { type CodedTag } from "./tag-code.model";

const SEPARATED_SYMBOL_WORDS: Record<string, string> = {
	"+": " plus ",
	"#": " sharp ",
	"/": " "
};
const JOINED_SYMBOL_WORDS: Record<string, string> = {
	"&": "and",
	"%": "percent",
	$: "dollar",
	"<": "less",
	">": "greater",
	"|": "or"
};
const NOT_IN_SLUG = /[^\p{L}\p{N}\s-]/gu;
const SEPARATOR_RUNS = /[\s-]+/g;
const EDGE_DASHES = /^-|-$/g;
const LETTER_NUMBER_EMOJI_OR_SPELLED_SYMBOL =
	/[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\p{Sc}\u20E3+#%&<>|]/u;

function fitInCode(slug: string) {
	if (slug.length <= MAX_TAG_CODE_LENGTH) return slug;
	return slug.slice(0, MAX_TAG_CODE_LENGTH).replace(/-$/, "");
}

export function tagCode(rawTag: string): string {
	const tag = normalizeTag(rawTag);
	const words = tag.replace(
		/[+#/]/g,
		symbol => SEPARATED_SYMBOL_WORDS[symbol]
	);
	const slug = words
		.replace(/[&%$<>|]/g, symbol => JOINED_SYMBOL_WORDS[symbol])
		.replace(NOT_IN_SLUG, "")
		.replace(SEPARATOR_RUNS, "-")
		.replace(EDGE_DASHES, "");
	return fitInCode(slug) || words.trim().replace(/\s+/g, "-") || tag;
}

export function isReadableTag(rawTag: string): boolean {
	return LETTER_NUMBER_EMOJI_OR_SPELLED_SYMBOL.test(normalizeTag(rawTag));
}

export function hasTagCode(item: CodedTag, code: string): boolean {
	return item.code === code || tagCode(item.tag) === code;
}
