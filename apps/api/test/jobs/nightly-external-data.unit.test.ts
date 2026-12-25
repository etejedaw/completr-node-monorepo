import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { scheduledJobs } from "croner";

import { NIGHTLY_EXTERNAL_DATA_SCHEDULER_NAME } from "../../src/jobs/jobs.constants";
import {
	runNightlyExternalData,
	startNightlyExternalDataScheduler
} from "../../src/jobs/nightly-external-data.scheduler";
import {
	nightlyFakes,
	runOutcome,
	startedRun,
	temporaryFailure
} from "./nightly-external-data.helper";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function runNight(fakes: ReturnType<typeof nightlyFakes>) {
	return runNightlyExternalData(
		new AbortController().signal,
		fakes.dependencies
	);
}

async function flushPromises() {
	for (let turn = 0; turn < 20; turn++) await Promise.resolve();
}

async function advance(milliseconds: number) {
	for (let elapsed = 0; elapsed < milliseconds; elapsed += MINUTE_MS) {
		mock.timers.tick(MINUTE_MS);
		await flushPromises();
	}
}

function findScheduledCron() {
	return scheduledJobs.find(
		job => job.name === NIGHTLY_EXTERNAL_DATA_SCHEDULER_NAME
	);
}

void describe("runNightlyExternalData", () => {
	void it("runs once with the whole nightly limit when it completes", async () => {
		const fakes = nightlyFakes([runOutcome()]);

		await runNight(fakes);

		assert.deepEqual(fakes.limits, [200]);
		assert.deepEqual(fakes.waits, []);
		assert.deepEqual(fakes.entries, ["info: started", "info: completed"]);
	});

	void it("retries a temporary failure with a growing wait and only the games left", async () => {
		const fakes = nightlyFakes([
			temporaryFailure(50),
			temporaryFailure(30),
			runOutcome()
		]);

		await runNight(fakes);

		assert.deepEqual(fakes.limits, [200, 150, 120]);
		assert.deepEqual(fakes.waits, [30 * MINUTE_MS, 60 * MINUTE_MS]);
	});

	void it("gives up after two retries and logs it", async () => {
		const fakes = nightlyFakes([
			temporaryFailure(),
			temporaryFailure(),
			temporaryFailure()
		]);

		await runNight(fakes);

		assert.equal(fakes.limits.length, 3);
		assert.deepEqual(fakes.entries, [
			"info: started",
			"warn: failed",
			"info: retry scheduled",
			"info: started",
			"warn: failed",
			"info: retry scheduled",
			"info: started",
			"warn: failed",
			"error: retries exhausted"
		]);
	});

	void it("does not retry a failure that is not temporary", async () => {
		const fakes = nightlyFakes([
			runOutcome({ status: "failed", isRetryable: false })
		]);

		await runNight(fakes);

		assert.deepEqual(fakes.waits, []);
		assert.equal(
			fakes.entries.at(-1),
			"warn: not retrying until the next night"
		);
	});

	void it("does not retry a cancelled run", async () => {
		const fakes = nightlyFakes([runOutcome({ status: "cancelled" })]);

		await runNight(fakes);

		assert.equal(fakes.limits.length, 1);
		assert.deepEqual(fakes.waits, []);
		assert.equal(fakes.entries.at(-1), "info: cancelled");
	});

	void it("does not retry once the nightly limit is spent", async () => {
		const fakes = nightlyFakes([
			temporaryFailure(150),
			temporaryFailure(50)
		]);

		await runNight(fakes);

		assert.deepEqual(fakes.limits, [200, 50]);
		assert.equal(
			fakes.entries.at(-1),
			"warn: not retrying: nightly games limit reached"
		);
	});

	void it("skips the night while another run is active", async () => {
		const fakes = nightlyFakes(["active"]);

		await runNight(fakes);

		assert.deepEqual(fakes.waits, []);
		assert.deepEqual(fakes.entries, [
			"warn: skipped: another run is active"
		]);
	});

	void it("drops the retry when an admin started another run during the wait", async () => {
		const fakes = nightlyFakes([temporaryFailure(), "active"]);

		await runNight(fakes);

		assert.equal(fakes.limits.length, 2);
		assert.equal(
			fakes.entries.at(-1),
			"warn: skipped: another run is active"
		);
	});

	void it("logs a run that cannot start without throwing", async () => {
		const fakes = nightlyFakes([new Error("database went away")]);

		await assert.doesNotReject(runNight(fakes));

		assert.deepEqual(fakes.entries, ["error: failed"]);
	});

	void it("logs a run that breaks midway without throwing", async () => {
		const fakes = nightlyFakes([]);
		fakes.dependencies.startRun = () =>
			Promise.resolve(startedRun(Promise.reject(new Error("broken"))));

		await assert.doesNotReject(runNight(fakes));

		assert.deepEqual(fakes.entries, ["info: started", "error: failed"]);
	});

	void it("cancels the pending retry on shutdown", async () => {
		const shutdown = new AbortController();
		const fakes = nightlyFakes([temporaryFailure()], (_wait, signal) =>
			delay(HOUR_MS, undefined, { signal, ref: false })
		);

		const night = runNightlyExternalData(
			shutdown.signal,
			fakes.dependencies
		);
		await flushPromises();
		assert.equal(fakes.waits.length, 1);
		shutdown.abort();
		await night;

		assert.equal(fakes.limits.length, 1);
		assert.equal(fakes.entries.at(-1), "info: stopped by shutdown");
	});

	void it("schedules no retry when the shutdown arrives during the run", async () => {
		const shutdown = new AbortController();
		const fakes = nightlyFakes([temporaryFailure()]);
		const { startRun } = fakes.dependencies;
		fakes.dependencies.startRun = limit => {
			shutdown.abort();
			return startRun(limit);
		};

		await runNightlyExternalData(shutdown.signal, fakes.dependencies);

		assert.deepEqual(fakes.waits, []);
	});
});

void describe("startNightlyExternalDataScheduler", () => {
	afterEach(() => {
		mock.timers.reset();
	});

	void it("fires only at 04:00 in Santiago, in summer and in winter", async () => {
		for (const [now, hoursUntilFire] of [
			["2026-12-24T05:00:00.000Z", 2],
			["2026-07-10T05:00:00.000Z", 3]
		] as const) {
			mock.timers.enable({
				apis: ["setTimeout", "Date"],
				now: new Date(now)
			});
			const fakes = nightlyFakes([runOutcome()]);
			const scheduler = startNightlyExternalDataScheduler(
				fakes.dependencies
			);
			try {
				await advance(hoursUntilFire * HOUR_MS - MINUTE_MS);
				assert.equal(fakes.limits.length, 0);
				await advance(2 * MINUTE_MS);
				assert.equal(fakes.limits.length, 1);
				await advance(20 * HOUR_MS);
				assert.equal(fakes.limits.length, 1);
			} finally {
				scheduler.stop();
				mock.timers.reset();
			}
		}
	});

	void it("never fires after being stopped, even twice", async () => {
		mock.timers.enable({
			apis: ["setTimeout", "Date"],
			now: new Date("2026-12-24T06:58:00.000Z")
		});
		const fakes = nightlyFakes([runOutcome()]);
		const scheduler = startNightlyExternalDataScheduler(fakes.dependencies);
		assert.ok(findScheduledCron());

		scheduler.stop();
		scheduler.stop();
		await advance(HOUR_MS);

		assert.equal(fakes.limits.length, 0);
		assert.equal(findScheduledCron(), undefined);
	});
});
