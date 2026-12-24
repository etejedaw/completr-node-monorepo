import {
	type PopularTag,
	type TagAppearance
} from "../../../../core/services/mood-tags.model";
import { type CodedTag } from "../../../../shared/utils/tag-code.model";

export interface GameTagChip extends CodedTag {
	players: number;
	mine: boolean;
}

export type GameTagSuggestionKind = "new" | "own" | "community";

export interface GameTagSuggestion extends CodedTag, TagAppearance {
	kind: GameTagSuggestionKind;
	games: number | null;
}

export interface GameTagSuggestionGroup {
	kind: GameTagSuggestionKind;
	heading: string | null;
	firstIndex: number;
	suggestions: GameTagSuggestion[];
}

export type GameTagsStatus = "loading" | "ready" | "error";

export interface GameTagSearchResult {
	query: string;
	tags: PopularTag[];
}
