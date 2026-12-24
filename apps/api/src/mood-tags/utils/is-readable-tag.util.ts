import { titleToSlug } from "../../common/utils/title-to-slug.util";

const LETTER_NUMBER_OR_EMOJI =
	/[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u20E3]/u;
const SPELLED_SYMBOL = /[+#]/;

export function isReadableTag(tag: string) {
	return (
		LETTER_NUMBER_OR_EMOJI.test(tag) ||
		SPELLED_SYMBOL.test(tag) ||
		titleToSlug(tag) !== ""
	);
}
