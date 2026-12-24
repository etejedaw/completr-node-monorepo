import { type UserTagRow } from "../mood-tags.interface";
import { toTagCode } from "./to-tag-code.util";

function byUsageThenSimplicity(a: UserTagRow, b: UserTagRow) {
	return (
		b.usageCount - a.usageCount ||
		a.tag.length - b.tag.length ||
		a.tag.localeCompare(b.tag)
	);
}

export function ownTagVersionByCode(tags: readonly UserTagRow[]) {
	const versions = new Map<string, string>();
	for (const { tag } of [...tags].sort(byUsageThenSimplicity)) {
		const code = toTagCode(tag);
		if (!versions.has(code)) versions.set(code, tag);
	}
	return versions;
}
