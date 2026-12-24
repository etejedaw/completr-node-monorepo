import {
	type PopularTag,
	type UserTag
} from "../../../../core/services/mood-tags.model";
import { normalizeTag } from "../../../../shared/utils/normalize-tag";
import {
	hasTagCode,
	isReadableTag,
	tagCode
} from "../../../../shared/utils/tag-code";
import { type CodedTag } from "../../../../shared/utils/tag-code.model";
import {
	type GameTagSuggestion,
	type GameTagSuggestionGroup
} from "./game-tags.model";

const SUGGESTIONS_SHOWN = 8;
const COMMUNITY_SUGGESTIONS_RESERVED = 3;

function matchesQuery(item: CodedTag, query: string, code: string) {
	return normalizeTag(item.tag).includes(query) || item.code.includes(code);
}

function closestFirst<Item extends CodedTag>(
	items: readonly Item[],
	query: string,
	code: string
) {
	const distance = (item: Item) => {
		if (item.tag === query) return 0;
		return hasTagCode(item, code) ? 1 : 2;
	};
	return [...items].sort((a, b) => distance(a) - distance(b));
}

function oncePerCode<Item extends CodedTag>(items: readonly Item[]) {
	const seen = new Set<string>();
	return items.filter(item => {
		if (seen.has(item.code)) return false;
		seen.add(item.code);
		return true;
	});
}

function ownSuggestion(tag: UserTag): GameTagSuggestion {
	return {
		kind: "own",
		tag: tag.tag,
		code: tag.code,
		games: tag.usageCount,
		icon: tag.icon,
		color: tag.color
	};
}

function communitySuggestion(tag: PopularTag): GameTagSuggestion {
	return {
		kind: "community",
		tag: tag.tag,
		code: tag.code,
		games: tag.games,
		icon: null,
		color: null
	};
}

function newSuggestion(tag: string): GameTagSuggestion {
	return {
		kind: "new",
		tag,
		code: tagCode(tag),
		games: null,
		icon: null,
		color: null
	};
}

export function buildGameTagSuggestions(
	query: string,
	taken: readonly CodedTag[],
	own: readonly UserTag[],
	community: readonly PopularTag[]
): GameTagSuggestion[] {
	const code = tagCode(query);
	const takenCodes = new Set(taken.map(item => item.code));
	const ownCodes = new Set(own.map(item => item.code));
	const matches = (item: CodedTag) =>
		!takenCodes.has(item.code) && matchesQuery(item, query, code);

	const ownMatches = oncePerCode(
		closestFirst(own.filter(matches), query, code)
	);
	const communityMatches = oncePerCode(
		closestFirst(community.filter(matches), query, code)
	).filter(item => !ownCodes.has(item.code));

	const reserved = Math.min(
		communityMatches.length,
		COMMUNITY_SUGGESTIONS_RESERVED
	);
	const shownOwn = ownMatches.slice(0, SUGGESTIONS_SHOWN - reserved);
	const shownCommunity = communityMatches.slice(
		0,
		SUGGESTIONS_SHOWN - shownOwn.length
	);

	const exists = [...taken, ...own, ...community].some(item =>
		hasTagCode(item, code)
	);
	const canCreate = isReadableTag(query) && !exists;
	return [
		...(canCreate ? [newSuggestion(query)] : []),
		...shownOwn.map(ownSuggestion),
		...shownCommunity.map(communitySuggestion)
	];
}

export function groupGameTagSuggestions(
	suggestions: readonly GameTagSuggestion[],
	communityHeading: string
): GameTagSuggestionGroup[] {
	const headings = {
		new: null,
		own: "Your tags",
		community: communityHeading
	};
	const groups: GameTagSuggestionGroup[] = [];
	suggestions.forEach((suggestion, index) => {
		const current = groups.at(-1);
		if (current?.kind === suggestion.kind) {
			current.suggestions.push(suggestion);
			return;
		}
		groups.push({
			kind: suggestion.kind,
			heading: headings[suggestion.kind],
			firstIndex: index,
			suggestions: [suggestion]
		});
	});
	return groups;
}
