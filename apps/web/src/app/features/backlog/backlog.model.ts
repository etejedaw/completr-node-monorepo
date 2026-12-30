import {
	type BacklogEntry,
	type BacklogStatus,
	type BulkResult
} from "../../core/models";
import { type Appendable } from "../../core/utils/http-params";

export interface BacklogListResponse {
	data: { backlog: BacklogEntry[]; total: number };
}

export interface BacklogSingleResponse {
	data: { backlog: BacklogEntry };
}

export interface BacklogUpdateResponse {
	data: { backlog: BacklogEntry; queueRemoved: boolean };
}

export interface CompilationGameRef {
	id: string;
	code: string;
	title: string;
	coverUrl: string | null;
	backgroundUrl: string | null;
}

export interface CompilationPromptPlatform {
	id: string;
	name: string;
}

export interface CompilationNextPrompt {
	type: "next";
	compilation: CompilationGameRef;
	game: CompilationGameRef;
	platform: CompilationPromptPlatform;
}

export interface CompilationFinishPart {
	game: CompilationGameRef;
	startedAt: string | null;
	finishedAt: string | null;
	realDuration: number | null;
}

export interface CompilationFinishPrompt {
	type: "finish";
	compilation: CompilationGameRef;
	platform: CompilationPromptPlatform;
	totalHours: number | null;
	startedAt: string | null;
	finishedAt: string | null;
	isPublic: boolean;
	parts: CompilationFinishPart[];
}

export type CompilationPrompt = CompilationNextPrompt | CompilationFinishPrompt;

export interface CompilationPromptResponse {
	data: { prompt: CompilationPrompt | null };
}

export interface BacklogFilters extends Record<string, Appendable> {
	status?: string;
	game_id?: string;
	platform_id?: string;
	platforms?: string;
	genres?: string;
	release_year_from?: number;
	release_year_to?: number;
	sort_by?: string;
	sort_order?: string;
	started_from?: string;
	started_to?: string;
	finished_from?: string;
	finished_to?: string;
	active_from?: string;
	active_to?: string;
	undated?: boolean;
	coop_only?: boolean;
	coop_with?: string;
	platinumed_only?: boolean;
	min_score?: number;
	max_score?: number;
	min_duration?: number;
	max_duration?: number;
	min_real_duration?: number;
	max_real_duration?: number;
	min_rating?: number;
	max_rating?: number;
	min_ratio?: number;
	max_ratio?: number;
	min_personal_ratio?: number;
	max_personal_ratio?: number;
	mood_tags?: string;
	search?: string;
	limit?: number;
	offset?: number;
}

export interface BacklogReviewDraft {
	content?: string;
	rating?: number;
}

export interface CreateBacklogDto {
	gameId: string;
	platformId: string;
	score: number;
	duration: number;
	status?: string;
	startedAt?: string;
	finishedAt?: string;
	realDuration?: number;
	userRating?: number;
	isPublic?: boolean;
	notes?: string;
	compilationGameId?: string;
	addToQueue?: boolean;
	addToShelf?: boolean;
	moodTags?: string[];
	review?: BacklogReviewDraft;
	progressNote?: string;
}

export interface UpdateBacklogDto {
	status?: string;
	startedAt?: string | null;
	finishedAt?: string | null;
	realDuration?: number | null;
	score?: number;
	duration?: number;
	userRating?: number | null;
	isPublic?: boolean;
	notes?: string | null;
	compilationGameId?: string | null;
}

export interface BacklogBulkChanges {
	status?: BacklogStatus;
	startedAt?: string | null;
	finishedAt?: string | null;
	userRating?: number | null;
	isPublic?: boolean;
}

export interface BacklogBulkUpdateResult extends BulkResult<"update"> {
	queueRemoved: string[];
}

export interface BacklogBulkRequests {
	update: { ids: string[]; changes: BacklogBulkChanges };
	delete: { ids: string[] };
}

export interface BacklogBulkResults {
	update: BacklogBulkUpdateResult;
	delete: BulkResult<"delete">;
}
