import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

import { ConnectionError } from "sequelize";

import { ServiceError } from "../../src/common/errors/service-error";
import { PinoLogger } from "../../src/common/logger/pino.logger";
import { ExternalDataAttempt } from "../../src/external-data-attempts/external-data-attempt.model";
import { GameExternal } from "../../src/game-external/game-external.model";
import { GameScore } from "../../src/game-scores/game-score.model";
import { Game } from "../../src/games/game.model";
import {
	registerExternalDataSources,
	registerIgdbRequestPacer
} from "../../src/games/services/external-data-sources.service";
import * as gamesExternalDataService from "../../src/games/services/games-external-data.service";
import { createRequestPacer } from "../../src/games/utils/create-request-pacer.util";
import { Job } from "../../src/jobs/job.model";
import { type NightlyExternalDataDependencies } from "../../src/jobs/jobs.interface";
import * as jobsService from "../../src/jobs/jobs.service";
import { runNightlyExternalData } from "../../src/jobs/nightly-external-data.scheduler";
import {
	createCatalogGame,
	deferred,
	fakeHltb,
	fakeIgdb,
	fakeMetacritic,
	hltbPages,
	linkExternal,
	metacriticDetail,
	metacriticPages,
	providerError,
	registerFakes
} from "../games/external-data-fakes.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { eventually } from "../helpers/eventually.helper";
import { createScoreSource } from "../helpers/factories.helper";
import { recordingLogger, startedRun } from "./nightly-external-data.helper";

const TITLES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];

registerIgdbRequestPacer(createRequestPacer(0));

useTestDatabase(async () => {
	await createScoreSource({ code: "metacritic", scale: 100 });
	await createScoreSource({ code: "igdb", scale: 100 });
});

beforeEach(async () => {
	await Job.destroy({ where: {} });
	await ExternalDataAttempt.destroy({ where: {} });
	await GameExternal.destroy({ where: {} });
	await GameScore.destroy({ where: {} });
	await Game.destroy({ where: {} });
	for (const title of TITLES) {
		const game = await createCatalogGame(title);
		await linkExternal(game.id, "hltb", title.toLowerCase());
	}
});

afterEach(() => {
	mock.restoreAll();
	registerExternalDataSources({});
});

function failingRequest(code: string, status: number) {
	return new ServiceError(code, {
		service: "Fake Provider",
		raw: { status }
	});
}

function registerFailingSources(errors: { metacritic: Error; hltb: Error }) {
	registerFakes({
		metacritic: fakeMetacritic(() => errors.metacritic),
		hltb: fakeHltb(() => errors.hltb)
	});
}

async function runToOutcome(limit?: number) {
	const { outcome } = await jobsService.startPopulateExternalData(limit);
	assert.ok(outcome);
	return outcome;
}

function realRunDependencies(onSleep: () => void = () => undefined) {
	const waits: number[] = [];
	const { logger, entries } = recordingLogger();
	const dependencies: NightlyExternalDataDependencies = {
		startExternalIdsRun: () => Promise.resolve(startedRun(null)),
		startRun: limit => jobsService.startPopulateExternalData(limit),
		sleep(milliseconds) {
			waits.push(milliseconds);
			onSleep();
			return Promise.resolve();
		},
		logger
	};
	return { dependencies, waits, entries };
}

void describe("startPopulateExternalData — outcome", () => {
	for (const { label, suffix, status, isRetryable } of [
		{ label: "timeouts", suffix: "TIMEOUT", isRetryable: true },
		{ label: "network errors", suffix: "REQUEST_ERROR", isRetryable: true },
		{
			label: "HTTP 503",
			suffix: "REQUEST_ERROR",
			status: 503,
			isRetryable: true
		},
		{
			label: "HTTP 400",
			suffix: "REQUEST_ERROR",
			status: 400,
			isRetryable: false
		},
		{ label: "parse errors", suffix: "PARSE_ERROR", isRetryable: false },
		{ label: "unknown errors", suffix: "SURPRISE", isRetryable: false }
	]) {
		void it(`${isRetryable ? "marks" : "does not mark"} a streak of ${label} in every source as retryable`, async () => {
			const errorOf = (source: string) =>
				status === undefined
					? providerError(`${source}_${suffix}`)
					: failingRequest(`${source}_${suffix}`, status);
			registerFailingSources({
				metacritic: errorOf("METACRITIC"),
				hltb: errorOf("HLTB")
			});

			const outcome = await runToOutcome();

			assert.equal(outcome.status, "failed");
			assert.equal(outcome.isRetryable, isRetryable);
			assert.equal(outcome.attemptedGames, 3);
		});
	}

	for (const suffix of ["RATE_LIMITED", "BLOCKED"]) {
		void it(`does not mark ${suffix} in every source as retryable`, async () => {
			registerFailingSources({
				metacritic: providerError(`METACRITIC_${suffix}`),
				hltb: providerError(`HLTB_${suffix}`)
			});

			const outcome = await runToOutcome();

			assert.equal(outcome.status, "failed");
			assert.equal(outcome.isRetryable, false);
			assert.equal(outcome.attemptedGames, 1);
		});
	}

	void it("is retryable when at least one of the pauses was temporary", async () => {
		registerFailingSources({
			metacritic: providerError("METACRITIC_BLOCKED"),
			hltb: providerError("HLTB_TIMEOUT")
		});

		const outcome = await runToOutcome();

		assert.equal(outcome.status, "failed");
		assert.equal(outcome.isRetryable, true);
	});

	void it("completes, with nothing to retry, while one source still works", async () => {
		registerFakes({
			metacritic: fakeMetacritic(() =>
				providerError("METACRITIC_TIMEOUT")
			),
			hltb: hltbPages([]),
			igdb: fakeIgdb({ search: () => providerError("IGDB_AUTH_ERROR") })
		});

		const outcome = await runToOutcome();

		assert.equal(outcome.status, "completed");
		assert.equal(outcome.isRetryable, false);
		assert.equal(outcome.attemptedGames, 5);
	});

	void it("logs each pause once", async () => {
		const warn = mock.method(PinoLogger.prototype, "warn");
		registerFakes({
			metacritic: fakeMetacritic(() =>
				providerError("METACRITIC_BLOCKED")
			),
			hltb: hltbPages([]),
			igdb: fakeIgdb({ search: () => providerError("IGDB_AUTH_ERROR") })
		});

		await runToOutcome();

		assert.deepEqual(
			warn.mock.calls
				.map(call => call.arguments[1])
				.filter(message => message.endsWith("paused")),
			["Metacritic paused", "IGDB paused"]
		);
	});

	void it("tells a lost database connection from a bug", async () => {
		registerFakes({ metacritic: metacriticPages([]), hltb: hltbPages([]) });
		const failures = [
			new ConnectionError(new Error("connection refused")),
			new TypeError("cannot read properties of undefined")
		];
		mock.method(
			gamesExternalDataService,
			"refreshExternalDataForGame",
			() => Promise.reject(failures.shift() as Error)
		);

		const lostConnection = await runToOutcome();
		const bug = await runToOutcome();

		assert.equal(lostConnection.isRetryable, true);
		assert.equal(lostConnection.attemptedGames, 1);
		assert.equal(bug.isRetryable, false);
	});

	void it("reports cancelled when an admin cancels during the failure that stops the job", async () => {
		const gate = deferred<Error>();
		const metacritic = fakeMetacritic(slug =>
			slug === "charlie"
				? gate.promise.then(error => Promise.reject(error))
				: providerError("METACRITIC_TIMEOUT")
		);
		registerFakes({
			metacritic,
			hltb: fakeHltb(() => providerError("HLTB_TIMEOUT"))
		});

		const { job, outcome } = await jobsService.startPopulateExternalData();
		await eventually(async () =>
			assert.equal(metacritic.calls.at(-1), "charlie")
		);
		await jobsService.cancelJob(job.id);
		gate.resolve(providerError("METACRITIC_TIMEOUT"));
		const run = await outcome;

		assert.equal(run?.status, "cancelled");
		assert.equal(run?.isRetryable, false);
		await job.reload();
		assert.equal(job.status, "cancelled");
	});
});

void describe("runNightlyExternalData — with real jobs", () => {
	void it("leaves one row per run and finishes the pending games when the source recovers", async () => {
		let isDown = true;
		registerFakes({
			metacritic: fakeMetacritic(slug =>
				isDown
					? providerError("METACRITIC_TIMEOUT")
					: metacriticDetail({
							slug,
							title: slug,
							metaScore: 80
						})
			),
			hltb: fakeHltb(() =>
				isDown ? providerError("HLTB_TIMEOUT") : undefined
			)
		});
		const night = realRunDependencies(() => {
			isDown = false;
		});

		await runNightlyExternalData(
			new AbortController().signal,
			night.dependencies
		);

		const jobs = await Job.findAll({ order: [["createdAt", "ASC"]] });
		assert.deepEqual(
			jobs.map(({ type, status }) => ({ type, status })),
			[
				{ type: "populate_external_data", status: "failed" },
				{ type: "populate_external_data", status: "completed" }
			]
		);
		assert.deepEqual(night.waits, [30 * 60_000]);
		assert.equal(
			await GameScore.count({ where: { source: "metacritic" } }),
			2
		);
	});

	void it("starts nothing while a manual run is active", async () => {
		const gate = deferred<ReturnType<typeof metacriticDetail>>();
		registerFakes({
			metacritic: fakeMetacritic(() => gate.promise),
			hltb: hltbPages([])
		});
		const manual = await jobsService.startPopulateExternalData(1);
		const night = realRunDependencies();

		await runNightlyExternalData(
			new AbortController().signal,
			night.dependencies
		);

		assert.deepEqual(night.entries, [
			"warn: skipped: another run is active"
		]);
		assert.equal(await Job.count(), 1);
		gate.resolve(
			metacriticDetail({ slug: "alpha", title: "Alpha", metaScore: 80 })
		);
		assert.equal((await manual.outcome)?.status, "completed");
	});

	void it("starts a single job when the night fires twice at once", async () => {
		registerFakes({ metacritic: metacriticPages([]), hltb: hltbPages([]) });
		const nights = [realRunDependencies(), realRunDependencies()];
		const gate = deferred<null>();
		mock.method(
			gamesExternalDataService,
			"findGamesMissingExternalData",
			async () => {
				await gate.promise;
				return {
					candidates: [],
					completeCount: 0,
					recentlyAttemptedCount: 0
				};
			}
		);

		const running = nights.map(night =>
			runNightlyExternalData(
				new AbortController().signal,
				night.dependencies
			)
		);
		await Promise.race(running);
		gate.resolve(null);
		await Promise.all(running);

		assert.equal(await Job.count(), 1);
	});

	void it("logs and creates no job when the sources are not registered", async () => {
		const night = realRunDependencies();

		await runNightlyExternalData(
			new AbortController().signal,
			night.dependencies
		);

		assert.deepEqual(night.entries, ["error: failed"]);
		assert.equal(await Job.count(), 0);
	});
});
