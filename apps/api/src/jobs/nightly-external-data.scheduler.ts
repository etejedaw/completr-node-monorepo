import { setTimeout as sleep } from "node:timers/promises";

import { Cron } from "croner";

import { PinoLogger } from "../common/logger/pino.logger";
import { describeFailure } from "../common/utils/describe-failure.util";
import {
	NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT,
	NIGHTLY_EXTERNAL_DATA_RETRY_DELAYS_MS,
	NIGHTLY_EXTERNAL_DATA_SCHEDULE,
	NIGHTLY_EXTERNAL_DATA_SCHEDULER_NAME,
	NIGHTLY_EXTERNAL_DATA_TIMEZONE
} from "./jobs.constants";
import {
	type ExternalDataRunOutcome,
	type NightlyExternalDataDependencies,
	type StoppableScheduler
} from "./jobs.interface";
import * as jobsService from "./jobs.service";

const OPERATION = "external data";

const SYSTEM_DEPENDENCIES: NightlyExternalDataDependencies = {
	startRun: limit => jobsService.startPopulateExternalData(limit),
	sleep: (milliseconds, signal) =>
		sleep(milliseconds, undefined, { signal, ref: false }),
	logger: new PinoLogger("Nightly Scheduler")
};

async function runOnce(
	gamesLimit: number,
	{ startRun, logger }: NightlyExternalDataDependencies
): Promise<ExternalDataRunOutcome | null> {
	const { job, outcome } = await startRun(gamesLimit);
	if (!outcome) {
		logger.warn(OPERATION, "skipped: another run is active", {
			jobId: job.id
		});
		return null;
	}

	logger.info(OPERATION, "started", { jobId: job.id, gamesLimit });
	const run = await outcome;
	const details = { jobId: job.id, summary: run.summary };
	if (run.status === "failed") logger.warn(OPERATION, "failed", details);
	else logger.info(OPERATION, run.status, details);
	return run;
}

async function runWithRetries(
	signal: AbortSignal,
	dependencies: NightlyExternalDataDependencies
) {
	const { sleep: wait, logger } = dependencies;
	const retryDelays = [...NIGHTLY_EXTERNAL_DATA_RETRY_DELAYS_MS];
	let remainingGames = NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT;

	while (!signal.aborted) {
		const run = await runOnce(remainingGames, dependencies);
		if (run?.status !== "failed" || signal.aborted) return;

		remainingGames -= run.attemptedGames;
		if (!run.isRetryable) {
			logger.warn(OPERATION, "not retrying until the next night");
			return;
		}
		if (remainingGames <= 0) {
			logger.warn(OPERATION, "not retrying: nightly games limit reached");
			return;
		}
		const delayMs = retryDelays.shift();
		if (delayMs === undefined) {
			logger.error(OPERATION, "retries exhausted");
			return;
		}

		logger.info(OPERATION, "retry scheduled", { delayMs, remainingGames });
		await wait(delayMs, signal);
	}
}

export async function runNightlyExternalData(
	signal: AbortSignal,
	dependencies = SYSTEM_DEPENDENCIES
): Promise<void> {
	const { logger } = dependencies;
	try {
		await runWithRetries(signal, dependencies);
	} catch (error) {
		if (signal.aborted) logger.info(OPERATION, "stopped by shutdown");
		else
			logger.error(OPERATION, "failed", {
				error: describeFailure(error)
			});
	}
}

export function startNightlyExternalDataScheduler(
	dependencies = SYSTEM_DEPENDENCIES
): StoppableScheduler {
	const shutdown = new AbortController();
	const cron = new Cron(
		NIGHTLY_EXTERNAL_DATA_SCHEDULE,
		{
			name: NIGHTLY_EXTERNAL_DATA_SCHEDULER_NAME,
			timezone: NIGHTLY_EXTERNAL_DATA_TIMEZONE,
			protect: true
		},
		() => runNightlyExternalData(shutdown.signal, dependencies)
	);
	return {
		stop() {
			cron.stop();
			shutdown.abort();
		}
	};
}
