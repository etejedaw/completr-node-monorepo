import { type UserRole } from "./user.model";

export interface RewindPremiumAccess {
	allowed: boolean;
	source: "role" | "full-grant" | "feature-grant" | null;
	expiresAt: string | null;
}

export const REWIND_PREMIUM_ACCESS_KINDS = ["premium", "gift"] as const;
export type RewindPremiumAccessKind =
	(typeof REWIND_PREMIUM_ACCESS_KINDS)[number];

export interface RewindGameRef {
	gameId: string;
	code: string;
	title: string;
	coverUrl: string | null;
	backgroundUrl: string | null;
}

export interface RewindFinishedGame extends RewindGameRef {
	finishedAt: string;
	platformAbbreviation: string | null;
}

export interface RewindClosedGame extends RewindFinishedGame {
	isPlatinumRun: boolean;
}

export interface RewindPlatinumGame extends RewindGameRef {
	platinumedAt: string;
	platformAbbreviation: string | null;
}

export const REWIND_PERIOD_STATUSES = ["scheduled", "open", "closed"] as const;
export type RewindPeriodStatus = (typeof REWIND_PERIOD_STATUSES)[number];

export interface RewindPeriod {
	status: RewindPeriodStatus;
	year: number;
	opensAt: string;
	closesAt: string;
}

export const REWIND_GENERATION_BLOCKS = [
	"period-closed",
	"requires-premium"
] as const;
export type RewindGenerationBlock = (typeof REWIND_GENERATION_BLOCKS)[number];

export interface RewindYearSummary {
	year: number;
	isGenerated: boolean;
	generationBlockedBy: RewindGenerationBlock | null;
	canWriteAiRecap: boolean;
	finishedCount: number;
	startedCount: number;
	hoursPlayed: number;
	persona: RewindPersonaCode;
	covers: RewindGameRef[];
}

export interface RewindYears {
	spotlightYear: number | null;
	period: RewindPeriod | null;
	years: RewindYearSummary[];
	premiumAccess: RewindPremiumAccess | null;
}

export interface RewindTotals {
	finished: number;
	abandoned: number;
	started: number;
	hoursPlayed: number;
	platinums: number | null;
	finishRate: number | null;
	averageRating: number | null;
	genresPlayed: number;
	platformsPlayed: number;
}

export interface RewindRatedGame extends RewindFinishedGame {
	userRating: number;
}

export interface RewindRatioGame extends RewindFinishedGame {
	personalRatio: number;
}

export interface RewindDurationGame extends RewindFinishedGame {
	hours: number;
	isEstimate: boolean;
}

export interface RewindClassicGame extends RewindFinishedGame {
	releaseYear: number;
}

export interface RewindGenre {
	code: string;
	name: string;
	count: number;
}

export interface RewindTag {
	name: string;
	count: number;
}

export interface RewindPlatform {
	name: string;
	abbreviation: string;
	count: number;
}

export interface RewindMonth {
	month: number;
	count: number;
}

export interface RewindStreak {
	months: number;
	fromMonth: number;
	toMonth: number;
}

export const REWIND_PERSONA_CODES = [
	"trophy-hunter",
	"marathoner",
	"short-and-sweet",
	"finisher",
	"genre-explorer",
	"picky-player",
	"steady-player"
] as const;
export type RewindPersonaCode = (typeof REWIND_PERSONA_CODES)[number];

export interface RewindHighlights {
	topRated: RewindRatedGame | null;
	bestRatio: RewindRatioGame | null;
	longest: RewindDurationGame | null;
	fastest: RewindDurationGame | null;
	favoriteGenre: RewindGenre | null;
	topPlatform: RewindPlatform | null;
	busiestMonth: RewindMonth | null;
	firstFinished: RewindFinishedGame | null;
	lastFinished: RewindFinishedGame | null;
	topGenres: RewindGenre[];
	topPlatforms: RewindPlatform[];
	longestStreak: RewindStreak | null;
	classic: RewindClassicGame | null;
}

export const REWIND_LENGTH_RANGES = [
	"under-5",
	"5-15",
	"15-30",
	"over-30"
] as const;
export type RewindLengthRange = (typeof REWIND_LENGTH_RANGES)[number];

export interface RewindLengthBucket {
	range: RewindLengthRange;
	count: number;
}

export interface RewindReleaseDecade {
	decade: number;
	count: number;
}

export interface RewindYearMix {
	lengthMix: RewindLengthBucket[];
	releaseDecades: RewindReleaseDecade[];
	gamesWithoutHours: number;
	gamesWithoutRelease: number;
}

export interface RewindOwner {
	username: string;
	name: string;
	avatarUrl: string | null;
	role: UserRole;
}

export interface Rewind {
	year: number;
	persona: RewindPersonaCode;
	user: RewindOwner;
	isSpotlight: boolean;
	otherYears: number[];
	totals: RewindTotals;
	finishedGames: RewindClosedGame[];
	abandonedGames: RewindClosedGame[];
	platinumGames: RewindPlatinumGame[] | null;
	topTags: RewindTag[] | null;
	highlights: RewindHighlights;
	yearMix: RewindYearMix;
	language: RewindLanguage;
	generatedAt: string;
	design: string;
	frozenAt: string | null;
	aiRecap: RewindAiRecap | null;
	premiumStats: RewindPremiumStats | null;
	premiumAccessKind: RewindPremiumAccessKind | null;
	ownerControls: RewindOwnerControls | null;
	premiumAccess: RewindPremiumAccess | null;
}

export const REWIND_LANGUAGES = ["en", "es"] as const;
export type RewindLanguage = (typeof REWIND_LANGUAGES)[number];

export const REWIND_INSIGHT_KINDS = [
	"taste-vs-critics",
	"genre-pattern",
	"seasonal-rhythm",
	"finish-discipline",
	"long-vs-short",
	"platform-habit",
	"backlog-comeback"
] as const;
export type RewindInsightKind = (typeof REWIND_INSIGHT_KINDS)[number];

export interface RewindInsight {
	kind: RewindInsightKind;
	title: string;
	body: string;
}

export interface RewindAiRecap {
	headline: string;
	summary: string;
	insights: RewindInsight[];
	funFact: string;
	nextYearChallenge: string;
}

export interface RewindMonthHours {
	month: number;
	hours: number;
}

export interface RewindCriticGap extends RewindGameRef {
	userRating: number;
	criticScore: number;
	gap: number;
}

export interface RewindBacklogFlowMonth {
	month: number;
	added: number;
	finished: number;
}

export interface RewindPremiumStats {
	hoursByMonth: RewindMonthHours[];
	tasteVsCritics: RewindCriticGap[];
	backlogFlow: RewindBacklogFlowMonth[];
	genreShare: RewindGenre[];
}

export const REWIND_AI_RECAP_STATES = [
	"ready",
	"failed",
	"available",
	"unavailable"
] as const;
export type RewindAiRecapState = (typeof REWIND_AI_RECAP_STATES)[number];

export const REWIND_REGENERATION_BLOCKS = [
	"period-closed",
	"requires-premium",
	"no-ai-access",
	"no-regenerations-left"
] as const;
export type RewindRegenerationBlock =
	(typeof REWIND_REGENERATION_BLOCKS)[number];

export interface RewindOwnerControls {
	includesPrivateRuns: boolean;
	includesNotes: boolean;
	regenerationsLeft: number;
	graceEndsAt: string | null;
	canRegenerate: boolean;
	regenerationBlockedBy: RewindRegenerationBlock | null;
	aiRecapState: RewindAiRecapState;
	periodOpen: boolean;
	periodStatus: RewindPeriodStatus;
	closesAt: string | null;
	frozenAt: string | null;
}

export interface GenerateRewindRequest {
	language: RewindLanguage;
	includePrivateRuns: boolean;
	includeNotes: boolean;
	writeAiRecap: boolean;
	expectedGeneratedAt: string | null;
}
