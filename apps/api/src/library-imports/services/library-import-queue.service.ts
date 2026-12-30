import { PinoLogger } from "../../common/logger/pino.logger";
import { describeFailure } from "../../common/utils/describe-failure.util";
import { type StoppableScheduler } from "../../jobs/jobs.interface";
import { QUEUE_RECOVERY_DELAY_MS } from "../library-imports.constants";
import {
	type LibraryImportQueue,
	type LibraryImportQueueDependencies
} from "../library-imports.interface";
import {
	claimNextImport,
	processLibraryImport,
	requeueInterruptedImports
} from "./library-import-processor.service";

const OPERATION = "library import queue";

export function createLibraryImportQueue({
	recoverInterrupted,
	claimNext,
	process,
	recoveryDelayMs,
	logger
}: LibraryImportQueueDependencies): LibraryImportQueue {
	const shutdown = new AbortController();
	let needsRecovery = false;
	let hasNewWork = false;
	let draining: Promise<void> | null = null;
	let recoveryTimer: NodeJS.Timeout | null = null;

	async function recoverIfNeeded() {
		if (!needsRecovery) return;
		const recoveredCount = await recoverInterrupted();
		needsRecovery = false;
		if (recoveredCount > 0)
			logger.warn(OPERATION, "interrupted imports queued again", {
				count: recoveredCount
			});
	}

	async function processNext() {
		const next = await claimNext();
		if (!next) return false;
		await process(next, shutdown.signal);
		return true;
	}

	async function drain() {
		while (hasNewWork && !shutdown.signal.aborted) {
			hasNewWork = false;
			await recoverIfNeeded();
			while (!shutdown.signal.aborted && (await processNext()));
		}
	}

	function scheduleRecovery(error: unknown) {
		if (shutdown.signal.aborted) return;
		logger.error(OPERATION, "stopped, retrying later", {
			error: describeFailure(error)
		});
		needsRecovery = true;
		recoveryTimer ??= setTimeout(() => {
			recoveryTimer = null;
			wake();
		}, recoveryDelayMs);
		recoveryTimer.unref();
	}

	function wake() {
		if (shutdown.signal.aborted) return;
		hasNewWork = true;
		draining ??= drain()
			.catch((error: unknown) => {
				hasNewWork = false;
				scheduleRecovery(error);
			})
			.finally(() => {
				draining = null;
				if (hasNewWork) wake();
			});
	}

	return {
		wake,
		recover() {
			needsRecovery = true;
			wake();
		},
		async whenIdle() {
			while (draining) await draining;
		},
		stop() {
			shutdown.abort();
			if (recoveryTimer) clearTimeout(recoveryTimer);
		}
	};
}

const libraryImportQueue = createLibraryImportQueue({
	recoverInterrupted: requeueInterruptedImports,
	claimNext: claimNextImport,
	process: processLibraryImport,
	recoveryDelayMs: QUEUE_RECOVERY_DELAY_MS,
	logger: new PinoLogger("LibraryImportQueue")
});

export function startLibraryImportQueue(): StoppableScheduler {
	libraryImportQueue.recover();
	return libraryImportQueue;
}

export function wakeLibraryImportQueue() {
	libraryImportQueue.wake();
}

export function whenLibraryImportsIdle() {
	return libraryImportQueue.whenIdle();
}
