import { type Logger } from "../../src/common/logger/logger.interface";
import { type Job } from "../../src/jobs/job.model";
import {
	type ExternalDataRunOutcome,
	type NightlyExternalDataDependencies,
	type StartedJob
} from "../../src/jobs/jobs.interface";

type LogLevel = "debug" | "info" | "warn" | "error";

export function recordingLogger() {
	const entries: string[] = [];
	const externalIdsEntries: string[] = [];
	const record = (level: LogLevel) => (operation: string, result: string) =>
		void (operation === "external ids" ? externalIdsEntries : entries).push(
			`${level}: ${result}`
		);
	const logger: Logger = {
		debug: record("debug"),
		info: record("info"),
		warn: record("warn"),
		error: record("error")
	};
	return { logger, entries, externalIdsEntries };
}

export function runOutcome(
	overrides: Partial<ExternalDataRunOutcome> = {}
): ExternalDataRunOutcome {
	return {
		status: "completed",
		attemptedGames: 10,
		isRetryable: false,
		summary: "summary",
		...overrides
	};
}

export function temporaryFailure(attemptedGames = 3) {
	return runOutcome({ status: "failed", isRetryable: true, attemptedGames });
}

export function startedRun(
	outcome: Promise<ExternalDataRunOutcome> | null
): StartedJob<ExternalDataRunOutcome> {
	return { job: { id: "job-id" } as Job, started: outcome !== null, outcome };
}

export function nightlyFakes(
	runs: (ExternalDataRunOutcome | "active" | Error)[],
	sleep: NightlyExternalDataDependencies["sleep"] = () => Promise.resolve()
) {
	const limits: number[] = [];
	const waits: number[] = [];
	const { logger, entries, externalIdsEntries } = recordingLogger();
	const pending = [...runs];
	const dependencies: NightlyExternalDataDependencies = {
		startExternalIdsRun: () =>
			Promise.resolve(startedRun(Promise.resolve(runOutcome()))),
		startRun(limit) {
			limits.push(limit);
			const next = pending.shift();
			if (next === undefined)
				return Promise.reject(new Error("unexpected extra run"));
			if (next instanceof Error) return Promise.reject(next);
			return Promise.resolve(
				startedRun(next === "active" ? null : Promise.resolve(next))
			);
		},
		sleep(milliseconds, signal) {
			waits.push(milliseconds);
			return sleep(milliseconds, signal);
		},
		logger
	};
	return { dependencies, limits, waits, entries, externalIdsEntries };
}
