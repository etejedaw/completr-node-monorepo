import { type TagIdentity } from "../mood-tags.interface";
import { normalizeTags } from "./normalize-tag.util";
import { toTagCode } from "./to-tag-code.util";

export function toTagIdentities(rawTags: readonly string[]): TagIdentity[] {
	const tagByCode = new Map<string, string>();
	for (const tag of normalizeTags(rawTags)) {
		const code = toTagCode(tag);
		if (!tagByCode.has(code)) tagByCode.set(code, tag);
	}
	return [...tagByCode].map(([code, tag]) => ({ tag, code }));
}

export function toTagCodes(rawTags: readonly string[]) {
	return toTagIdentities(rawTags).map(({ code }) => code);
}
