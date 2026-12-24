import { type UserTag } from "../../core/services/mood-tags.model";
import { type CodedTag } from "../../shared/utils/tag-code.model";

export function favoriteNamesOf(tags: readonly UserTag[]) {
	return tags
		.filter(tag => tag.favoriteOrder !== null)
		.sort((a, b) => (a.favoriteOrder ?? 0) - (b.favoriteOrder ?? 0))
		.map(tag => tag.tag);
}

export function tagsNamed(tags: readonly UserTag[], names: readonly string[]) {
	const byName = new Map(tags.map(tag => [tag.tag, tag]));
	return names.flatMap(name => byName.get(name) ?? []);
}

export function favoritesThenMostUsed(
	tags: readonly UserTag[],
	favorites: readonly string[]
) {
	const favoriteNames = new Set(favorites);
	const others = tags
		.filter(tag => !favoriteNames.has(tag.tag))
		.sort(
			(a, b) => b.usageCount - a.usageCount || a.tag.localeCompare(b.tag)
		);
	return [...tagsNamed(tags, favorites), ...others];
}

export function renameTag(
	tags: readonly UserTag[],
	code: string,
	renamed: CodedTag
) {
	const mergesIntoExisting =
		code !== renamed.code && tags.some(tag => tag.code === renamed.code);
	const remaining = mergesIntoExisting
		? tags.filter(tag => tag.code !== code)
		: tags;
	return remaining.map(tag =>
		tag.code === code || tag.code === renamed.code
			? { ...tag, tag: renamed.tag, code: renamed.code }
			: tag
	);
}

export function gamesLabel(count: number) {
	return `${count} ${count === 1 ? "game" : "games"}`;
}
