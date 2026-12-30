import { ConnectionError, Op, TimeoutError, type Transaction } from "sequelize";

import * as backlogService from "../backlog/backlog.service";
import { environmentConfig } from "../common/config/environment.config";
import { ServiceError } from "../common/errors/service-error";
import { PinoLogger } from "../common/logger/pino.logger";
import { acquireAdvisoryLock } from "../common/utils/acquire-advisory-lock.util";
import { describeFailure } from "../common/utils/describe-failure.util";
import * as coopRunsService from "../coop-runs/coop-runs.service";
import { sequelize } from "../database/sequelize.database";
import * as gameExternalService from "../game-external/game-external.service";
import * as gamePopularityService from "../game-popularity/game-popularity.service";
import * as gameScoresService from "../game-scores/game-scores.service";
import * as gameTimesService from "../game-times/game-times.service";
import {
	EXTERNAL_DATA_SOURCES,
	HLTB_ID_LOOKUP_PAUSED,
	REQUIRED_EXTERNAL_DATA_SOURCES
} from "../games/games.constants";
import * as gamesService from "../games/games.service";
import { type ExternalDataResult } from "../games/games-external-data.interface";
import * as reviewsService from "../reviews/reviews.service";
import * as rewindFreezeService from "../rewind/services/rewind-freeze.service";
import * as usersService from "../users/services/users.service";
import * as jobsServiceError from "./errors/jobs.service-error";
import { Job } from "./job.model";
import {
	ACTIVE_JOB_STATUSES,
	COMMUNITY_AGGREGATION_BATCH_SIZE,
	INTERRUPTED_JOB_RESULT,
	JOB_TYPES,
	JOBS_LIST_LIMIT,
	MIN_COMMUNITY_SAMPLE_RATIO,
	MIN_COMMUNITY_SAMPLE_SIZE,
	NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT,
	RAWG_POPULATE_REQUEST_INTERVAL_MS
} from "./jobs.constants";
import {
	type CommunityAggregate,
	type ExternalDataFailureStreaks,
	type ExternalDataJobReport,
	type ExternalDataPauseNotice,
	type ExternalDataRunOutcome,
	type JobRunOutcome,
	type StartedJob
} from "./jobs.interface";
import { createExternalDataReport } from "./utils/create-external-data-report.util";
import { describeExternalDataReport } from "./utils/describe-external-data-report.util";
import { describeExternalIdsReport } from "./utils/describe-external-ids-report.util";
import { describeRewindFreezeReport } from "./utils/describe-rewind-freeze-report.util";
import { tallyExternalDataResults } from "./utils/tally-external-data-results.util";

const logger = new PinoLogger("Jobs");

let activeExternalDataRun: Promise<ExternalDataRunOutcome> | null = null;
let requestedExternalDataRun: Promise<void> | null = null;

export async function findAll() {
	return Job.findAll({
		order: [
			["createdAt", "DESC"],
			["id", "DESC"]
		],
		limit: JOBS_LIST_LIMIT
	});
}

async function findOrCreateActiveJob(
	type: string,
	transaction: Transaction
): Promise<Omit<StartedJob, "outcome">> {
	await acquireAdvisoryLock(`jobs:${type}`, transaction);
	const existing = await Job.findOne({
		where: { type, status: { [Op.in]: ACTIVE_JOB_STATUSES } },
		transaction
	});
	if (existing) return { job: existing, started: false };

	const job = await Job.create({ type, status: "running" }, { transaction });
	return { job, started: true };
}

async function startJob<Outcome>(
	type: string,
	runner: (jobId: string) => Promise<Outcome>
): Promise<StartedJob<Outcome>> {
	const { job, started } = await sequelize.transaction(transaction =>
		findOrCreateActiveJob(type, transaction)
	);
	if (!started) return { job, started, outcome: null };

	const outcome = runner(job.id);
	outcome.catch(ignoreRunnerFailure);
	return { job, started, outcome };
}

function ignoreRunnerFailure() {
	return undefined;
}

export async function failInterruptedJobs() {
	const [interruptedCount] = await Job.update(
		{
			status: "failed",
			result: INTERRUPTED_JOB_RESULT,
			completedAt: new Date()
		},
		{ where: { status: { [Op.in]: ACTIVE_JOB_STATUSES } } }
	);
	return interruptedCount;
}

async function completeJob(jobId: string, result: string) {
	await Job.update(
		{ status: "completed", result, completedAt: new Date() },
		{ where: { id: jobId } }
	);
}

async function isCancelled(jobId: string) {
	const job = await Job.findByPk(jobId);
	return job?.status === "cancelled";
}

export async function cancelJob(jobId: string) {
	const [cancelledCount] = await Job.update(
		{ status: "cancelled", completedAt: new Date() },
		{ where: { id: jobId, status: "running" } }
	);
	if (cancelledCount === 0) throw jobsServiceError.notFoundError();
}

async function failJob(jobId: string, result: string) {
	await Job.update(
		{ status: "failed", result, completedAt: new Date() },
		{ where: { id: jobId } }
	);
}

export async function startPopulateRawg(limit?: number) {
	gamesService.assertRawgEnabled();

	return startJob(JOB_TYPES.populateRawg, jobId =>
		runPopulateRawg(jobId, limit)
	);
}

function isRawgNotFound(error: unknown) {
	return error instanceof ServiceError && error.code === "RAWG_NOT_FOUND";
}

function pauseBetweenRawgRequests() {
	const intervalMs =
		environmentConfig.NODE_ENV === "test"
			? 0
			: RAWG_POPULATE_REQUEST_INTERVAL_MS;
	return new Promise(resolve => setTimeout(resolve, intervalMs));
}

async function runPopulateRawg(jobId: string, limit?: number) {
	let processed = 0;
	let notFound = 0;

	try {
		const gameIdsWithRawg =
			await gameExternalService.findGameIdsBySource("rawg");
		const hasRawg = new Set(gameIdsWithRawg);

		const allGames = await gamesService.findActiveGameSummaries();

		let toProcess = allGames.filter(game => !hasRawg.has(game.id));
		if (limit) toProcess = toProcess.slice(0, limit);

		for (const game of toProcess) {
			if (await isCancelled(jobId)) {
				await completeJob(
					jobId,
					`Cancelled after ${processed} processed. Not found: ${notFound}`
				);
				return;
			}
			try {
				const rawgId = await gamesService.findRawgIdBySlug(game.code);
				if (rawgId) {
					await gameExternalService.create(
						game.id,
						"rawg",
						String(rawgId)
					);
					processed++;
				}
			} catch (error) {
				if (!isRawgNotFound(error)) throw error;
				notFound++;
			}
			await pauseBetweenRawgRequests();
		}

		await completeJob(
			jobId,
			`Processed: ${processed}, Not found: ${notFound}, Skipped: ${hasRawg.size}, Total: ${allGames.length}`
		);
	} catch (error) {
		await failJob(
			jobId,
			`Failed after ${processed} processed, ${notFound} not found. Reason: ${describeFailure(error)}`
		);
	}
}

export async function startPopulateExternalData(limit?: number) {
	gamesService.assertExternalDataSourcesAvailable(
		REQUIRED_EXTERNAL_DATA_SOURCES
	);

	const run = await startJob(JOB_TYPES.populateExternalData, jobId =>
		runPopulateExternalData(jobId, limit)
	);
	if (run.outcome) activeExternalDataRun = run.outcome;
	return run;
}

export function requestPopulateExternalData(): Promise<void> {
	requestedExternalDataRun ??= startExternalDataRunAfterActive().finally(
		() => {
			requestedExternalDataRun = null;
		}
	);
	return requestedExternalDataRun;
}

async function startExternalDataRunAfterActive() {
	let awaitedRun: Promise<unknown> | null = null;
	for (;;) {
		const { started } = await startPopulateExternalData(
			NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT
		);
		if (started || activeExternalDataRun === awaitedRun) return;
		awaitedRun = activeExternalDataRun;
		await awaitedRun;
	}
}

async function settleRunningJob(
	jobId: string,
	status: "completed" | "failed",
	result: string
) {
	const [settled] = await Job.update(
		{ status, result, completedAt: new Date() },
		{ where: { id: jobId, status: "running" } }
	);
	if (settled === 0)
		await Job.update(
			{ result },
			{ where: { id: jobId, status: "cancelled" } }
		);
	return settled > 0;
}

async function reportRunningProgress(jobId: string, progress: string) {
	await Job.update(
		{ result: `Running. ${progress}` },
		{ where: { id: jobId, status: "running" } }
	);
}

function isTemporaryDatabaseFailure(error: unknown) {
	return error instanceof ConnectionError || error instanceof TimeoutError;
}

async function failExternalDataJob(
	jobId: string,
	report: ExternalDataJobReport,
	stop: { reason: string; isRetryable: boolean; attemptedGames: number }
): Promise<ExternalDataRunOutcome> {
	logger.warn(JOB_TYPES.populateExternalData, "stopped", {
		jobId,
		stopReason: stop.reason
	});
	const summary = `${describeExternalDataReport(report)}. Stopped: ${stop.reason}`;
	const settled = await settleRunningJob(jobId, "failed", summary);
	return {
		status: settled ? "failed" : "cancelled",
		attemptedGames: stop.attemptedGames,
		isRetryable: settled && stop.isRetryable,
		summary
	};
}

async function completeExternalDataJob(
	jobId: string,
	report: ExternalDataJobReport,
	summary: string
): Promise<ExternalDataRunOutcome> {
	const settled = await settleRunningJob(jobId, "completed", summary);
	return {
		status: settled ? "completed" : "cancelled",
		attemptedGames: report.processed,
		isRetryable: false,
		summary
	};
}

function warnAboutPauses(jobId: string, pauses: ExternalDataPauseNotice[]) {
	for (const { label, reason } of pauses)
		logger.warn(JOB_TYPES.populateExternalData, `${label} paused`, {
			jobId,
			reason
		});
}

function waitedOnlyForHltbId(results: ExternalDataResult[]) {
	return results.every(
		({ errorCode }) => errorCode === HLTB_ID_LOOKUP_PAUSED
	);
}

async function runPopulateExternalData(
	jobId: string,
	limit = Number.POSITIVE_INFINITY
): Promise<ExternalDataRunOutcome> {
	const availableSources = EXTERNAL_DATA_SOURCES.filter(
		gamesService.isExternalDataSourceTracked
	);
	const report = createExternalDataReport(availableSources.includes("igdb"));
	const streaks: ExternalDataFailureStreaks = {
		metacritic: 0,
		hltb: 0,
		igdb: 0,
		wikidata: 0
	};
	let gamesInProgress = 0;

	try {
		const { candidates, completeCount, recentlyAttemptedCount } =
			await gamesService.findGamesMissingExternalData();
		report.candidates = candidates.length;
		report.skippedComplete = completeCount;
		report.skippedRecentlyAttempted = recentlyAttemptedCount;
		await reportRunningProgress(jobId, describeExternalDataReport(report));

		for (const { game, sources } of candidates) {
			if (report.processed >= limit) break;
			const activeSources = sources.filter(
				source => !report.pauses[source]
			);
			if (activeSources.length === 0) {
				report.skippedPaused++;
				continue;
			}
			if (await isCancelled(jobId))
				return await completeExternalDataJob(
					jobId,
					report,
					`Cancelled. ${describeExternalDataReport(report)}`
				);

			gamesInProgress = 1;
			const results = await gamesService.refreshExternalDataForGame(
				game,
				activeSources,
				{ resolveHltbId: report.hltbIdLookupPausedReason === null }
			);
			gamesInProgress = 0;
			if (!waitedOnlyForHltbId(results)) report.processed++;

			warnAboutPauses(
				jobId,
				tallyExternalDataResults(report, results, streaks)
			);
			if (availableSources.every(source => report.pauses[source]))
				return await failExternalDataJob(jobId, report, {
					reason: "every source is paused",
					isRetryable: Object.values(report.pauses).some(
						pause => pause.isTemporary
					),
					attemptedGames: report.processed
				});
			await reportRunningProgress(
				jobId,
				describeExternalDataReport(report)
			);
		}

		return await completeExternalDataJob(
			jobId,
			report,
			describeExternalDataReport(report)
		);
	} catch (error) {
		return failExternalDataJob(jobId, report, {
			reason: describeFailure(error),
			isRetryable: isTemporaryDatabaseFailure(error),
			attemptedGames: report.processed + gamesInProgress
		});
	}
}

export async function startCompleteExternalIds() {
	gamesService.assertExternalIdResolverAvailable();

	return startJob(JOB_TYPES.completeExternalIds, runCompleteExternalIds);
}

async function runCompleteExternalIds(jobId: string): Promise<JobRunOutcome> {
	let progress = "";

	try {
		const report = await gamesService.completeExternalIds({
			isCancelled: () => isCancelled(jobId),
			onProgress: async partialReport => {
				progress = describeExternalIdsReport(partialReport);
				await reportRunningProgress(jobId, progress);
			}
		});
		const summary = `${report.cancelled ? "Cancelled. " : ""}${describeExternalIdsReport(report)}`;
		const settled = await settleRunningJob(jobId, "completed", summary);
		return { status: settled ? "completed" : "cancelled", summary };
	} catch (error) {
		const reason = describeFailure(error);
		logger.warn(JOB_TYPES.completeExternalIds, "stopped", {
			jobId,
			reason
		});
		const summary = [progress, `Stopped: ${reason}`]
			.filter(Boolean)
			.join(". ");
		const settled = await settleRunningJob(jobId, "failed", summary);
		return { status: settled ? "failed" : "cancelled", summary };
	}
}

export async function startCalculateRatings() {
	return startJob(JOB_TYPES.calculateRatings, runCalculateRatings);
}

async function runCalculateRatings(jobId: string) {
	await runCommunityAggregation(jobId, {
		sampleLabel: "reviews",
		loadAggregates: async () =>
			(await reviewsService.findAggregatedRatingsByGame()).map(
				({ gameId, avgRating, reviewCount }) => ({
					gameId,
					average: avgRating,
					count: Number(reviewCount)
				})
			),
		storeMany: entries =>
			gameScoresService.upsertScores(
				entries.map(({ gameId, value }) => ({
					gameId,
					source: "completr",
					score: value
				}))
			)
	});
}

export async function startCalculateDurations() {
	return startJob(JOB_TYPES.calculateDurations, runCalculateDurations);
}

async function runCalculateDurations(jobId: string) {
	await runCommunityAggregation(jobId, {
		sampleLabel: "entries",
		loadAggregates: async () =>
			(await backlogService.findAggregatedRealDurationsByGame()).map(
				({ gameId, avgDuration, entryCount }) => ({
					gameId,
					average: avgDuration,
					count: Number(entryCount)
				})
			),
		storeMany: entries =>
			gameTimesService.upsertTimes(
				entries.map(({ gameId, value }) => ({
					gameId,
					source: "completr",
					duration: value
				}))
			)
	});
}

async function runCommunityAggregation(
	jobId: string,
	aggregation: {
		sampleLabel: string;
		loadAggregates: () => Promise<CommunityAggregate[]>;
		storeMany: (
			entries: { gameId: string; value: number }[]
		) => Promise<unknown>;
	}
) {
	let updated = 0;
	let skipped = 0;

	try {
		const totalUsers = await usersService.countActiveUsers();
		const minimumSample = Math.max(
			MIN_COMMUNITY_SAMPLE_SIZE,
			Math.ceil(totalUsers * MIN_COMMUNITY_SAMPLE_RATIO)
		);

		const eligible: { gameId: string; value: number }[] = [];
		for (const {
			gameId,
			average,
			count
		} of await aggregation.loadAggregates()) {
			if (count < minimumSample) {
				skipped++;
				continue;
			}
			eligible.push({
				gameId,
				value: Math.round(average * 100) / 100
			});
		}

		for (
			let offset = 0;
			offset < eligible.length;
			offset += COMMUNITY_AGGREGATION_BATCH_SIZE
		) {
			const batch = eligible.slice(
				offset,
				offset + COMMUNITY_AGGREGATION_BATCH_SIZE
			);
			await aggregation.storeMany(batch);
			updated += batch.length;
		}

		await completeJob(
			jobId,
			`Updated: ${updated}, Skipped: ${skipped} (min ${minimumSample} ${aggregation.sampleLabel}, ${totalUsers} users)`
		);
	} catch (error) {
		await failJob(
			jobId,
			`Failed after ${updated} updated. Reason: ${describeFailure(error)}`
		);
	}
}

export async function startCleanupCoopRuns() {
	return startJob(JOB_TYPES.cleanupCoopRuns, runCleanupCoopRuns);
}

async function runCleanupCoopRuns(jobId: string) {
	try {
		const removed = await coopRunsService.cleanupOrphanRuns();
		await completeJob(jobId, `Removed ${removed} orphan coop runs`);
	} catch (error) {
		await failJob(jobId, `Failed. Reason: ${describeFailure(error)}`);
	}
}

export async function startRecomputePopularity() {
	return startJob(JOB_TYPES.recomputePopularity, runRecomputePopularity);
}

async function runRecomputePopularity(jobId: string) {
	try {
		const total = await gamePopularityService.recomputeAllPopularity();
		await completeJob(jobId, `Recomputed popularity for ${total} games`);
	} catch (error) {
		await failJob(jobId, `Failed. Reason: ${describeFailure(error)}`);
	}
}

export async function startRewindFreeze() {
	return startJob(JOB_TYPES.rewindFreeze, runRewindFreeze);
}

async function runRewindFreeze(jobId: string) {
	try {
		const report = await rewindFreezeService.freezeClosedRewindEditions();
		const result = describeRewindFreezeReport(report);
		if (report.failed > 0) await failJob(jobId, result);
		else await completeJob(jobId, result);
	} catch (error) {
		await failJob(jobId, `Failed. Reason: ${describeFailure(error)}`);
	}
}
