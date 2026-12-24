import { computed, DestroyRef, inject, signal } from "@angular/core";
import { catchError, of, type Subscription } from "rxjs";

import { MoodTagsService } from "../../../core/services/mood-tags";
import { type CommunityTag } from "../../../core/services/mood-tags.model";
import { hasTagCode, tagCode } from "../../../shared/utils/tag-code";
import {
	type CommunityTagSuggestionsOptions,
	type LoadedCommunityTags
} from "./inject-community-tag-suggestions.model";

const SUGGESTIONS_SHOWN = 8;

function isVersionOf(suggestion: CommunityTag, tag: string) {
	return hasTagCode(suggestion, tagCode(tag));
}

export function hasSuggestedTag(
	tags: readonly string[],
	suggestion: CommunityTag
) {
	return tags.some(tag => isVersionOf(suggestion, tag));
}

export function toggleSuggestedTag(
	tags: readonly string[],
	suggestion: CommunityTag
) {
	return hasSuggestedTag(tags, suggestion)
		? tags.filter(tag => !isVersionOf(suggestion, tag))
		: [...tags, suggestion.myVersion ?? suggestion.tag];
}

export function injectCommunityTagSuggestions(
	options: CommunityTagSuggestionsOptions
) {
	const moodTagsService = inject(MoodTagsService);
	const loaded = signal<LoadedCommunityTags | null>(null);
	let request: Subscription | undefined;
	inject(DestroyRef).onDestroy(() => request?.unsubscribe());

	const suggestions = computed(() => {
		const current = loaded();
		if (!current || current.gameId !== options.gameId()) return [];
		return current.tags
			.filter(item => item.players > 0)
			.slice(0, SUGGESTIONS_SHOWN);
	});

	const load = (gameId: string) => {
		request?.unsubscribe();
		loaded.set(null);
		request = moodTagsService
			.getCommunityTags(gameId)
			.pipe(catchError(() => of([])))
			.subscribe(tags => loaded.set({ gameId, tags }));
	};

	return { suggestions, load };
}
