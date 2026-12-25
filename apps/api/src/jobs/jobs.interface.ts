import { type Logger } from "../common/logger/logger.interface";
import { type ExternalDataSource } from "../games/games.constants";
import { type Job } from "./job.model";

export interface ExternalDataSourceTally {
	updated: number;
	notFound: number;
	ambiguous: number;
	noData: number;
	failed: number;
}

export interface ExternalDataJobReport {
	candidates: number;
	processed: number;
	skippedComplete: number;
	skippedRecentlyAttempted: number;
	metacritic: ExternalDataSourceTally;
	hltb: ExternalDataSourceTally;
	igdb: ExternalDataSourceTally | null;
	hltbIdLookupPausedReason: string | null;
	hltbSkippedWithoutId: number;
	pauses: Partial<Record<ExternalDataSource, ExternalDataPause>>;
	skippedPaused: number;
}

export interface ExternalDataFailureStreaks {
	metacritic: number;
	hltb: number;
	igdb: number;
	wikidata: number;
}

export interface StartedJob<Outcome = unknown> {
	job: Job;
	started: boolean;
	outcome: Promise<Outcome> | null;
}

export interface ExternalDataPause {
	reason: string;
	isTemporary: boolean;
}

export interface ExternalDataPauseNotice {
	label: string;
	reason: string;
}

export interface JobRunOutcome {
	status: "completed" | "failed" | "cancelled";
	summary: string;
}

export interface ExternalDataRunOutcome extends JobRunOutcome {
	attemptedGames: number;
	isRetryable: boolean;
}

export interface StoppableScheduler {
	stop(): void;
}

export interface NightlyExternalDataDependencies {
	startExternalIdsRun(): Promise<StartedJob<JobRunOutcome>>;
	startRun(limit: number): Promise<StartedJob<ExternalDataRunOutcome>>;
	sleep(milliseconds: number, signal: AbortSignal): Promise<void>;
	logger: Logger;
}

export interface CommunityAggregate {
	gameId: string;
	average: number;
	count: number;
}
