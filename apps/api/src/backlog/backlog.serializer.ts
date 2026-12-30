import { calculateRatio } from "../common/utils/calculate-ratio.util";
import { type SerializedGamePlatinum } from "../game-platinum/game-platinum.types";
import { type Game } from "../games/game.model";
import { type Platform } from "../platforms/platform.model";
import { type CoopMemberSummary } from "./backlog.interface";
import { type Backlog } from "./backlog.model";
import { type CompilationPrompt } from "./backlog-compilation.types";

export function backlogSerializer(
	backlogEntry: Backlog,
	review?: { content: string | null; rating: number | null } | null,
	moodTags?: string[],
	latestProgress?: { note: string; createdAt: Date } | null,
	coopMembers?: CoopMemberSummary[],
	platinum?: SerializedGamePlatinum | null
) {
	return {
		id: backlogEntry.id,
		status: backlogEntry.status,
		score: backlogEntry.score,
		duration: backlogEntry.duration,
		ratio: calculateRatio(backlogEntry.score, backlogEntry.duration),
		personalRatio: calculateRatio(
			backlogEntry.score,
			backlogEntry.realDuration
		),
		startedAt: backlogEntry.startedAt,
		finishedAt: backlogEntry.finishedAt,
		realDuration: backlogEntry.realDuration,
		userRating: backlogEntry.userRating,
		isPublic: backlogEntry.isPublic,
		notes: backlogEntry.notes,
		hasReview: !!review?.content?.trim(),
		reviewContent: review?.content ?? null,
		review: review
			? { content: review.content, rating: review.rating }
			: null,
		moodTags: moodTags ?? [],
		latestProgress: latestProgress ?? null,
		coopRunId: backlogEntry.coopRunId ?? null,
		coopMembers: coopMembers ?? [],
		game: gameSerializer(backlogEntry.Game),
		platform: platformSerializer(backlogEntry.Platform),
		compilationGame: backlogEntry.CompilationGame
			? gameSummarySerializer(backlogEntry.CompilationGame)
			: null,
		isCompilationSummary: backlogEntry.isCompilationSummary,
		compilationPartsCount: backlogEntry.compilationPartsCount ?? null,
		...(platinum !== undefined && { platinum })
	};
}

function gameSummarySerializer(game: Game) {
	return {
		id: game.id,
		code: game.code,
		title: game.title,
		coverUrl: game.coverUrl,
		backgroundUrl: game.backgroundUrl
	};
}

export function compilationPromptSerializer(prompt: CompilationPrompt) {
	if (!prompt) return null;
	const base = {
		type: prompt.type,
		compilation: gameSummarySerializer(prompt.compilation),
		platform: { id: prompt.platform.id, name: prompt.platform.name }
	};
	if (prompt.type === "next")
		return { ...base, game: gameSummarySerializer(prompt.game) };

	return {
		...base,
		totalHours: prompt.totalHours,
		startedAt: prompt.startedAt,
		finishedAt: prompt.finishedAt,
		isPublic: prompt.isPublic,
		parts: prompt.parts.map(({ game, run }) => ({
			game: gameSummarySerializer(game),
			startedAt: run.startedAt,
			finishedAt: run.finishedAt,
			realDuration: run.realDuration
		}))
	};
}

export function backlogPublicSerializer(
	backlogEntry: Backlog,
	review?: { content: string | null; rating: number | null } | null,
	moodTags?: string[],
	latestProgress?: { note: string; createdAt: Date } | null,
	coopMembers?: CoopMemberSummary[],
	platinum?: SerializedGamePlatinum | null
) {
	const full = backlogSerializer(
		backlogEntry,
		review,
		moodTags,
		latestProgress,
		coopMembers,
		platinum
	);
	const { notes: _notes, latestProgress: _lp, ...publicEntry } = full;
	return publicEntry;
}

function gameSerializer(game: Game) {
	return {
		id: game.id,
		code: game.code,
		title: game.title,
		coverUrl: game.coverUrl,
		backgroundUrl: game.backgroundUrl,
		isDlc: game.isDlc
	};
}

function platformSerializer(platform: Platform) {
	return {
		id: platform.id,
		abbreviation: platform.abbreviation
	};
}
