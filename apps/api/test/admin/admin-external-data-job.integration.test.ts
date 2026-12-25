import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { AuditLog } from "../../src/audit/audit.model";
import { ServiceError } from "../../src/common/errors/service-error";
import { ExternalDataAttempt } from "../../src/external-data-attempts/external-data-attempt.model";
import { GameExternal } from "../../src/game-external/game-external.model";
import { GameScore } from "../../src/game-scores/game-score.model";
import { GameTime } from "../../src/game-times/game-time.model";
import { Game } from "../../src/games/game.model";
import {
	registerExternalDataSources,
	registerIgdbRequestPacer
} from "../../src/games/services/external-data-sources.service";
import { createRequestPacer } from "../../src/games/utils/create-request-pacer.util";
import { Job } from "../../src/jobs/job.model";
import {
	createCatalogGame,
	deferred,
	fakeHltb,
	fakeIgdb,
	fakeMetacritic,
	fakeWikidata,
	hltbCandidate,
	hltbDetail,
	hltbPages,
	igdbGame,
	linkExternal,
	metacriticDetail,
	metacriticPages,
	providerError,
	registerFakes as registerSourceFakes,
	wikidataCandidates
} from "../games/external-data-fakes.helper";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { eventually } from "../helpers/eventually.helper";
import {
	createGameScore,
	createGameTime,
	createScoreSource
} from "../helpers/factories.helper";

const JOB_TIMEOUT_MS = 15_000;
const JOB_POLL_INTERVAL_MS = 25;

let authorization: string;

registerIgdbRequestPacer(createRequestPacer(0));

useTestDatabase(async () => {
	await createScoreSource({ code: "metacritic", scale: 100 });
	await createScoreSource({ code: "igdb", scale: 100 });
	authorization = (await createUserWithSession("admin")).authorization;
});

beforeEach(async () => {
	await Job.destroy({ where: {} });
	await ExternalDataAttempt.destroy({ where: {} });
	await GameExternal.destroy({ where: {} });
	await GameScore.destroy({ where: {} });
	await GameTime.destroy({ where: {} });
	await Game.destroy({ where: {} });
});

afterEach(() => {
	registerExternalDataSources({});
});

function ratedIgdb() {
	return fakeIgdb({
		search: title => [igdbGame({ id: 1, name: title, rating: 80 })]
	});
}

function registerFakes(fakes: Parameters<typeof registerSourceFakes>[0]) {
	registerSourceFakes({ igdb: ratedIgdb(), ...fakes });
}

async function finishedJob(jobId: string) {
	const deadline = Date.now() + JOB_TIMEOUT_MS;
	for (;;) {
		const job = await Job.findByPk(jobId);
		assert.ok(job);
		if (job.status !== "running") return job;
		assert.ok(Date.now() < deadline, "the job never finished");
		await delay(JOB_POLL_INTERVAL_MS);
	}
}

function startJob(query: Record<string, string> = {}) {
	return api()
		.post("/admin/jobs/populate-external-data")
		.query(query)
		.set("Authorization", authorization);
}

async function runJob(query: Record<string, string> = {}) {
	const response = await startJob(query);
	assert.equal(response.status, 202);
	assert.equal(response.body.data.job.type, "populate_external_data");
	assert.equal(response.body.data.job.status, "running");
	return finishedJob(response.body.data.job.id);
}

function report(fields: {
	candidates: number;
	processed: number;
	mcUpdated?: number;
	hltbUpdated?: number;
	skipped?: number;
	recentlyAttempted?: number;
	mc?: [number, number, number, number];
	hltb?: [number, number, number, number];
	igdbUpdated?: number;
	igdb?: [number, number, number, number];
	hltbIdLookupPaused?: { reason: string; skippedWithoutId: number };
	paused?: string[];
	skippedPaused?: number;
}) {
	const [mcNotFound, mcAmbiguous, mcNoData, mcFailed] = fields.mc ?? [
		0, 0, 0, 0
	];
	const [hNotFound, hAmbiguous, hNoData, hFailed] = fields.hltb ?? [
		0, 0, 0, 0
	];
	const [iNotFound, iAmbiguous, iNoData, iFailed] = fields.igdb ?? [
		0, 0, 0, 0
	];
	return [
		`Candidates: ${fields.candidates}, Processed: ${fields.processed}, Metacritic scores updated: ${fields.mcUpdated ?? 0}, HLTB durations updated: ${fields.hltbUpdated ?? 0}, IGDB scores updated: ${fields.igdbUpdated ?? fields.processed}, Skipped complete: ${fields.skipped ?? 0}, Skipped recently attempted: ${fields.recentlyAttempted ?? 0}`,
		`Metacritic not found: ${mcNotFound}, ambiguous: ${mcAmbiguous}, no data: ${mcNoData}, failed: ${mcFailed}`,
		`HLTB not found: ${hNotFound}, ambiguous: ${hAmbiguous}, no data: ${hNoData}, failed: ${hFailed}`,
		`IGDB not found: ${iNotFound}, ambiguous: ${iAmbiguous}, no data: ${iNoData}, failed: ${iFailed}`,
		...(fields.hltbIdLookupPaused
			? [
					`HLTB ID lookup paused: ${fields.hltbIdLookupPaused.reason}, HLTB skipped without ID: ${fields.hltbIdLookupPaused.skippedWithoutId}`
				]
			: []),
		...(fields.paused
			? [
					...fields.paused,
					`Skipped with their sources paused: ${fields.skippedPaused ?? 0}`
				]
			: [])
	].join(". ");
}

function rateLimitedWithDetail(code: string, retryAfterMs: number) {
	return new ServiceError(code, {
		service: "Fake Provider",
		raw: {
			kind: "RATE_LIMITED",
			url: "https://example.test/",
			status: 429,
			attempts: 1,
			retryAfterMs
		}
	});
}

const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number) {
	return new Date(Date.now() - days * DAY_MS);
}

function recordAttempt(
	gameId: string,
	source: "metacritic" | "hltb",
	status: "not_found" | "ambiguous" | "no_data" | "failed",
	attemptedAt: Date
) {
	return ExternalDataAttempt.create({ gameId, source, status, attemptedAt });
}

async function attemptOf(gameId: string, source: "metacritic" | "hltb") {
	return ExternalDataAttempt.findOne({ where: { gameId, source } });
}

function scorePage(slug: string, title: string, metaScore: number) {
	return metacriticDetail({ slug, title, metaScore });
}

void describe("POST /admin/jobs/populate-external-data — selection", () => {
	void it("picks active games missing either value and asks each one only for what it lacks", async () => {
		const missingBoth = await createCatalogGame("Alpha");
		await linkExternal(missingBoth.id, "hltb", "a");
		const missingScore = await createCatalogGame("Bravo");
		await linkExternal(missingScore.id, "hltb", "b");
		await createGameTime(missingScore.id, "hltb", 10);
		const missingTime = await createCatalogGame("Charlie");
		await linkExternal(missingTime.id, "hltb", "c");
		await createGameScore(missingTime.id, "metacritic", 70);
		const complete = await createCatalogGame("Delta");
		await linkExternal(complete.id, "hltb", "d");
		await createGameScore(complete.id, "metacritic", 70);
		await createGameTime(complete.id, "hltb", 10);
		await createGameScore(complete.id, "igdb", 80);
		const inactive = await createCatalogGame("Echo", { isActive: false });
		await linkExternal(inactive.id, "hltb", "e");
		const metacritic = metacriticPages([
			scorePage("alpha", "Alpha", 81),
			scorePage("bravo", "Bravo", 82),
			scorePage("charlie", "Charlie", 83),
			scorePage("delta", "Delta", 84),
			scorePage("echo", "Echo", 85)
		]);
		const hltb = hltbPages(
			["a", "b", "c", "d", "e"].map(id =>
				hltbDetail({ id, mainStoryHours: 5 })
			)
		);
		registerFakes({ metacritic, hltb });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 3,
				processed: 3,
				mcUpdated: 2,
				hltbUpdated: 2,
				skipped: 1
			})
		);
		assert.deepEqual(metacritic.calls, ["alpha", "bravo"]);
		assert.deepEqual(hltb.calls, ["a", "c"]);
		assert.equal(
			(await GameTime.findOne({ where: { gameId: missingScore.id } }))
				?.duration,
			10
		);
		assert.equal(
			(
				await GameScore.findOne({
					where: { gameId: missingTime.id, source: "metacritic" }
				})
			)?.score,
			70
		);
		assert.equal(
			await GameScore.count({ where: { gameId: inactive.id } }),
			0
		);
	});

	void it("keeps a game with an external id but no value among the candidates", async () => {
		const game = await createCatalogGame("Alpha");
		await linkExternal(game.id, "metacritic", "alpha-pc");
		await createGameTime(game.id, "hltb", 10);
		const metacritic = metacriticPages([
			scorePage("alpha-pc", "Alpha", 90)
		]);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.deepEqual(metacritic.calls, ["alpha-pc"]);
		assert.equal(
			(
				await GameScore.findOne({
					where: { gameId: game.id, source: "metacritic" }
				})
			)?.score,
			90
		);
	});

	void it("processes at most the limit while reporting every candidate", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		await createCatalogGame("Charlie");
		const metacritic = metacriticPages([
			scorePage("alpha", "Alpha", 81),
			scorePage("bravo", "Bravo", 82),
			scorePage("charlie", "Charlie", 83)
		]);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob({ limit: "2" });

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 3,
				processed: 2,
				mcUpdated: 2,
				hltb: [2, 0, 0, 0]
			})
		);
		assert.deepEqual(metacritic.calls, ["alpha", "bravo"]);
		assert.equal(
			await GameScore.count({ where: { source: "metacritic" } }),
			2
		);
	});

	for (const limit of ["0", "-1", "abc", "1.5", ""]) {
		void it(`answers 422 for limit "${limit}" and starts no job`, async () => {
			registerFakes({
				metacritic: metacriticPages([]),
				hltb: hltbPages([])
			});

			const response = await startJob({ limit });

			assert.equal(response.status, 422);
			assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
			assert.equal(await Job.count(), 0);
		});
	}

	void it("answers 422 for an unknown query key", async () => {
		registerFakes({ metacritic: metacriticPages([]), hltb: hltbPages([]) });

		const response = await startJob({ force: "true" });

		assert.equal(response.status, 422);
		assert.equal(await Job.count(), 0);
	});

	void it("completes with zeros on an empty catalog", async () => {
		registerFakes({ metacritic: metacriticPages([]), hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(job.result, report({ candidates: 0, processed: 0 }));
	});
});

void describe("POST /admin/jobs/populate-external-data — start", () => {
	for (const registered of [
		{ label: "Metacritic", fakes: { hltb: hltbPages([]) } },
		{ label: "HLTB", fakes: { metacritic: metacriticPages([]) } },
		{ label: "any source", fakes: {} }
	]) {
		void it(`answers 503 and starts no job when ${registered.label} is not registered`, async () => {
			await createCatalogGame("Alpha");
			registerFakes(registered.fakes);

			const response = await startJob();

			assert.equal(response.status, 503);
			assert.equal(
				response.body.type,
				"GAME_EXTERNAL_DATA_SOURCE_UNAVAILABLE"
			);
			assert.equal(await Job.count(), 0);
		});
	}

	void it("records the start in the audit log", async () => {
		registerFakes({ metacritic: metacriticPages([]), hltb: hltbPages([]) });

		const response = await startJob();
		const jobId = response.body.data.job.id as string;
		await finishedJob(jobId);

		await eventually(async () => {
			const entry = await AuditLog.findOne({
				where: { action: "job_started", targetId: jobId }
			});
			assert.ok(entry);
			assert.equal(entry.targetType, "job");
		});
	});

	void it("does not start a second job while one is running, even on a double click", async () => {
		await createCatalogGame("Alpha");
		const gate = deferred<ReturnType<typeof metacriticDetail>>();
		registerFakes({
			metacritic: fakeMetacritic(() => gate.promise),
			hltb: hltbPages([])
		});

		const first = await startJob();
		const [second, third] = await Promise.all([startJob(), startJob()]);

		assert.equal(first.status, 202);
		assert.equal(second.body.data.job.id, first.body.data.job.id);
		assert.equal(third.body.data.job.id, first.body.data.job.id);
		assert.equal(
			await Job.count({ where: { type: "populate_external_data" } }),
			1
		);

		gate.resolve(scorePage("alpha", "Alpha", 80));
		const job = await finishedJob(first.body.data.job.id);
		assert.equal(job.status, "completed");
	});
});

void describe("POST /admin/jobs/populate-external-data — outcomes", () => {
	void it("keeps going after not found, ambiguous and no data and counts each one", async () => {
		await createCatalogGame("Unknown Game");
		await createCatalogGame("Doom", { releaseAt: "1993-12-10" });
		const noData = await createCatalogGame("Celeste");
		await linkExternal(noData.id, "hltb", "celeste");
		const good = await createCatalogGame("Hades");
		await linkExternal(good.id, "hltb", "hades");
		const metacritic = metacriticPages([
			metacriticDetail({
				slug: "doom",
				title: "DOOM",
				releaseYear: 2016,
				metaScore: 85
			}),
			metacriticDetail({ slug: "celeste", title: "Celeste" }),
			scorePage("hades", "Hades", 93)
		]);
		const hltb = hltbPages([
			hltbDetail({ id: "celeste", mainStoryHours: null }),
			hltbDetail({ id: "hades", mainStoryHours: 21.5 })
		]);
		registerFakes({ metacritic, hltb });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 4,
				processed: 4,
				mcUpdated: 1,
				hltbUpdated: 1,
				mc: [1, 1, 1, 0],
				hltb: [2, 0, 1, 0]
			})
		);
		assert.equal(
			(
				await GameScore.findOne({
					where: { gameId: good.id, source: "metacritic" }
				})
			)?.score,
			93
		);
		assert.equal(
			(await GameTime.findOne({ where: { gameId: good.id } }))?.duration,
			21.5
		);
		assert.deepEqual(hltb.calls, ["celeste", "hades"]);
	});

	for (const suffix of ["RATE_LIMITED", "BLOCKED"]) {
		void it(`pauses Metacritic on METACRITIC_${suffix} and keeps going with the other sources`, async () => {
			await createCatalogGame("Alpha");
			const failing = await createCatalogGame("Bravo");
			const last = await createCatalogGame("Charlie");
			await linkExternal(last.id, "hltb", "c");
			const metacritic = fakeMetacritic(slug =>
				slug === "alpha"
					? scorePage("alpha", "Alpha", 80)
					: providerError(`METACRITIC_${suffix}`)
			);
			registerFakes({
				metacritic,
				hltb: hltbPages([hltbDetail({ id: "c", mainStoryHours: 5 })])
			});

			const job = await runJob();

			assert.equal(job.status, "completed");
			assert.ok(job.completedAt);
			assert.equal(
				job.result,
				report({
					candidates: 3,
					processed: 3,
					mcUpdated: 1,
					hltbUpdated: 1,
					mc: [0, 0, 0, 1],
					hltb: [2, 0, 0, 0],
					paused: [`Metacritic paused: METACRITIC_${suffix}`]
				})
			);
			assert.deepEqual(metacritic.calls, ["alpha", "bravo"]);
			assert.equal(await attemptOf(failing.id, "metacritic"), null);
			assert.equal(await attemptOf(last.id, "metacritic"), null);
			assert.equal(
				(await GameTime.findOne({ where: { gameId: last.id } }))
					?.duration,
				5
			);
		});
	}

	void it("pauses HLTB on HLTB_BLOCKED and keeps saving Metacritic scores", async () => {
		const hltbIds = ["a", "b"];
		for (const title of ["Alpha", "Bravo"]) {
			const game = await createCatalogGame(title);
			await linkExternal(game.id, "hltb", hltbIds.shift() as string);
		}
		const hltb = fakeHltb(() => providerError("HLTB_BLOCKED"));
		registerFakes({
			metacritic: metacriticPages([
				scorePage("alpha", "Alpha", 80),
				scorePage("bravo", "Bravo", 70)
			]),
			hltb
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.match(job.result ?? "", /\. HLTB paused: HLTB_BLOCKED\./);
		assert.deepEqual(hltb.calls, ["a"]);
		assert.equal(
			await GameScore.count({ where: { source: "metacritic" } }),
			2
		);
	});

	void it("treats an isolated parse error as an attempt of that game and keeps asking", async () => {
		const strange = await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		const metacritic = fakeMetacritic(slug =>
			slug === "alpha"
				? providerError("METACRITIC_PARSE_ERROR")
				: scorePage("bravo", "Bravo", 70)
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const first = await runJob();
		const second = await runJob();

		assert.equal(first.status, "completed");
		assert.equal(
			first.result,
			report({
				candidates: 2,
				processed: 2,
				mcUpdated: 1,
				mc: [0, 0, 0, 1],
				hltb: [2, 0, 0, 0]
			})
		);
		assert.equal(
			(await attemptOf(strange.id, "metacritic"))?.status,
			"failed"
		);
		assert.equal(second.status, "completed");
		assert.deepEqual(metacritic.calls, ["alpha", "bravo"]);
	});

	void it("pauses a source after three parse errors in a row", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie", "Delta"])
			await createCatalogGame(title);
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_PARSE_ERROR")
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.match(
			job.result ?? "",
			/Metacritic paused: METACRITIC_PARSE_ERROR \(3 failures in a row\)/
		);
		assert.equal(metacritic.calls.length, 3);
	});

	void it("fails once every source is paused and asks nothing else", async () => {
		for (const [title, hltbId] of [
			["Alpha", "a"],
			["Bravo", "b"]
		] as const) {
			const game = await createCatalogGame(title);
			await linkExternal(game.id, "hltb", hltbId);
		}
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_BLOCKED")
		);
		const hltb = fakeHltb(() => providerError("HLTB_RATE_LIMITED"));
		const igdb = fakeIgdb({
			search: () => providerError("IGDB_AUTH_ERROR")
		});
		registerFakes({ metacritic, hltb, igdb });

		const job = await runJob();

		assert.equal(job.status, "failed");
		assert.equal(
			job.result,
			`${report({
				candidates: 2,
				processed: 1,
				igdbUpdated: 0,
				mc: [0, 0, 0, 1],
				hltb: [0, 0, 0, 1],
				igdb: [0, 0, 0, 1],
				paused: [
					"Metacritic paused: METACRITIC_BLOCKED",
					"HLTB paused: HLTB_RATE_LIMITED",
					"IGDB paused: IGDB_AUTH_ERROR"
				]
			})}. Stopped: every source is paused`
		);
		assert.deepEqual(metacritic.calls, ["alpha"]);
		assert.deepEqual(hltb.calls, ["a"]);
	});

	void it("skips the games that only wait for a paused source without spending the limit", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie"]) {
			const game = await createCatalogGame(title);
			await createGameTime(game.id, "hltb", 10);
			await createGameScore(game.id, "igdb", 80);
		}
		await createCatalogGame("Delta");
		const lastProcessed = await createCatalogGame("Echo");
		const beyondLimit = await createCatalogGame("Foxtrot");
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_BLOCKED")
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob({ limit: "3" });

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 6,
				processed: 3,
				igdbUpdated: 2,
				mc: [0, 0, 0, 1],
				hltb: [2, 0, 0, 0],
				paused: ["Metacritic paused: METACRITIC_BLOCKED"],
				skippedPaused: 2
			})
		);
		assert.deepEqual(metacritic.calls, ["alpha"]);
		assert.equal(await ExternalDataAttempt.count(), 2);
		assert.ok(await attemptOf(lastProcessed.id, "hltb"));
		assert.equal(await attemptOf(beyondLimit.id, "hltb"), null);
	});

	void it("does not spend the limit on games that only wait for the paused HLTB ID lookup", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie"]) {
			const game = await createCatalogGame(title);
			await createGameScore(game.id, "metacritic", 70);
			await createGameScore(game.id, "igdb", 80);
		}
		await createCatalogGame("Delta");
		const metacritic = metacriticPages([scorePage("delta", "Delta", 90)]);
		registerFakes({
			metacritic,
			hltb: hltbPages([]),
			wikidata: fakeWikidata(() => providerError("WIKIDATA_BLOCKED"))
		});

		const job = await runJob({ limit: "2" });

		assert.equal(job.status, "completed");
		assert.match(job.result ?? "", /Candidates: 4, Processed: 2,/);
		assert.match(job.result ?? "", /HLTB skipped without ID: 3$/);
		assert.deepEqual(metacritic.calls, ["delta"]);
	});

	void it("reaches the whole catalog over several nights while a source stays blocked", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie", "Delta", "Echo"])
			await createCatalogGame(title);
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_BLOCKED")
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const scoredPerNight: number[] = [];
		for (let night = 0; night < 4; night++) {
			const job = await runJob({ limit: "2" });
			assert.equal(job.status, "completed");
			scoredPerNight.push(
				await GameScore.count({ where: { source: "igdb" } })
			);
		}

		assert.deepEqual(scoredPerNight, [2, 3, 4, 5]);
		assert.equal(metacritic.calls.length, 4);
		assert.equal(
			await ExternalDataAttempt.count({
				where: { source: "metacritic" }
			}),
			0
		);
	});

	void it("keeps going after an isolated timeout or request error", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		await createCatalogGame("Charlie");
		const metacritic = fakeMetacritic(slug => {
			if (slug === "alpha") return providerError("METACRITIC_TIMEOUT");
			if (slug === "bravo")
				return providerError("METACRITIC_REQUEST_ERROR");
			return scorePage("charlie", "Charlie", 70);
		});
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 3,
				processed: 3,
				mcUpdated: 1,
				mc: [0, 0, 0, 2],
				hltb: [3, 0, 0, 0]
			})
		);
	});

	void it("pauses a source after three transient failures in a row", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie", "Delta"])
			await createCatalogGame(title);
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_TIMEOUT")
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 4,
				processed: 4,
				mc: [0, 0, 0, 3],
				hltb: [4, 0, 0, 0],
				paused: [
					"Metacritic paused: METACRITIC_TIMEOUT (3 failures in a row)"
				]
			})
		);
		assert.equal(metacritic.calls.length, 3);
	});

	void it("resets the transient failure streak after a good answer", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie", "Delta", "Echo"])
			await createCatalogGame(title);
		const metacritic = fakeMetacritic(slug =>
			slug === "charlie"
				? scorePage("charlie", "Charlie", 70)
				: providerError("METACRITIC_TIMEOUT")
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(metacritic.calls.length, 5);
	});

	void it("fails the job with the reason when saving breaks", async () => {
		const game = await createCatalogGame("Alpha");
		registerFakes({
			metacritic: metacriticPages([scorePage("alpha", "Alpha", 80)]),
			hltb: hltbPages([])
		});
		await GameScore.sequelize!.query(
			`UPDATE "ScoreSources" SET code = 'metacritic-renamed' WHERE code = 'metacritic'`
		);

		try {
			const job = await runJob();

			assert.equal(job.status, "failed");
			assert.match(
				job.result ?? "",
				/^Candidates: 1, Processed: 0, .*\. Stopped: /
			);
			assert.equal(
				await GameScore.count({
					where: { gameId: game.id, source: "metacritic" }
				}),
				0
			);
		} finally {
			await GameScore.sequelize!.query(
				`UPDATE "ScoreSources" SET code = 'metacritic' WHERE code = 'metacritic-renamed'`
			);
		}
	});
});

void describe("POST /admin/jobs/populate-external-data — progress", () => {
	void it("shows the partial report while running and the final one without the prefix", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		const gate = deferred<ReturnType<typeof metacriticDetail>>();
		const metacritic = fakeMetacritic(slug =>
			slug === "bravo" ? gate.promise : scorePage("alpha", "Alpha", 80)
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const started = await startJob();
		const jobId = started.body.data.job.id as string;
		const afterFirstGame = report({
			candidates: 2,
			processed: 1,
			mcUpdated: 1,
			hltb: [1, 0, 0, 0]
		});
		await eventually(async () => {
			const current = await Job.findByPk(jobId);
			assert.equal(current?.status, "running");
			assert.equal(current?.result, `Running. ${afterFirstGame}`);
		});

		const listing = await api()
			.get("/admin/jobs")
			.set("Authorization", authorization)
			.expect(200);
		const listed = listing.body.data.jobs.find(
			(entry: { id: string }) => entry.id === jobId
		);
		assert.equal(listed.result, `Running. ${afterFirstGame}`);

		gate.resolve(scorePage("bravo", "Bravo", 70));
		const job = await finishedJob(jobId);
		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 2,
				processed: 2,
				mcUpdated: 2,
				hltb: [2, 0, 0, 0]
			})
		);
	});

	void it("does not overwrite the result of a job cancelled between games", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		const gate = deferred<ReturnType<typeof metacriticDetail>>();
		const metacritic = fakeMetacritic(slug =>
			slug === "alpha" ? gate.promise : scorePage("bravo", "Bravo", 70)
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const started = await startJob();
		const jobId = started.body.data.job.id as string;
		await eventually(async () =>
			assert.deepEqual(metacritic.calls, ["alpha"])
		);
		await api()
			.delete(`/admin/jobs/${jobId}`)
			.set("Authorization", authorization)
			.expect(204);
		gate.resolve(scorePage("alpha", "Alpha", 80));

		const job = await eventually(async () => {
			const current = await Job.findByPk(jobId);
			assert.ok(current);
			assert.ok(current.result?.startsWith("Cancelled."));
			return current;
		});
		await delay(JOB_POLL_INTERVAL_MS * 4);
		await job.reload();
		assert.equal(job.status, "cancelled");
		assert.ok(job.result?.startsWith("Cancelled."));
	});
});

void describe("POST /admin/jobs/populate-external-data — cancellation", () => {
	void it("stops before the next game once cancelled and keeps it cancelled", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		const gate = deferred<ReturnType<typeof metacriticDetail>>();
		const metacritic = fakeMetacritic(slug =>
			slug === "alpha" ? gate.promise : scorePage("bravo", "Bravo", 70)
		);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const started = await startJob();
		const jobId = started.body.data.job.id as string;
		await eventually(async () =>
			assert.deepEqual(metacritic.calls, ["alpha"])
		);

		const cancel = await api()
			.delete(`/admin/jobs/${jobId}`)
			.set("Authorization", authorization);
		assert.equal(cancel.status, 204);
		gate.resolve(scorePage("alpha", "Alpha", 80));

		const job = await eventually(async () => {
			const current = await Job.findByPk(jobId);
			assert.ok(current);
			assert.ok(current.result?.startsWith("Cancelled."));
			return current;
		});
		assert.equal(job.status, "cancelled");
		assert.equal(
			job.result,
			`Cancelled. ${report({
				candidates: 2,
				processed: 1,
				mcUpdated: 1,
				hltb: [1, 0, 0, 0]
			})}`
		);
		assert.deepEqual(metacritic.calls, ["alpha"]);
	});

	void it("keeps the pause in the result of a job cancelled after it", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo");
		await createCatalogGame("Charlie");
		const gate = deferred<ReturnType<typeof igdbGame>[]>();
		const igdb = fakeIgdb({
			search: title =>
				title === "Bravo"
					? gate.promise
					: [igdbGame({ id: 1, name: title, rating: 80 })]
		});
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_BLOCKED")
		);
		registerFakes({ metacritic, hltb: hltbPages([]), igdb });

		const started = await startJob();
		const jobId = started.body.data.job.id as string;
		await eventually(async () =>
			assert.ok(igdb.calls.some(call => call.includes("Bravo")))
		);
		await api()
			.delete(`/admin/jobs/${jobId}`)
			.set("Authorization", authorization)
			.expect(204);
		gate.resolve([igdbGame({ id: 2, name: "Bravo", rating: 80 })]);

		const job = await eventually(async () => {
			const current = await Job.findByPk(jobId);
			assert.ok(current);
			assert.ok(current.result?.startsWith("Cancelled."));
			return current;
		});
		assert.equal(job.status, "cancelled");
		assert.match(
			job.result ?? "",
			/Processed: 2,.*Metacritic paused: METACRITIC_BLOCKED/
		);
		assert.deepEqual(metacritic.calls, ["alpha"]);
	});
});

void describe("POST /admin/jobs/populate-external-data — HLTB id through Wikidata", () => {
	void it("resolves and stores the HLTB id of games that have none", async () => {
		const game = await createCatalogGame("Alpha", { code: "alpha-slug" });
		const wikidata = wikidataCandidates([
			hltbCandidate({ hltbId: "11", rawgSlug: "alpha-slug" })
		]);
		registerFakes({
			metacritic: metacriticPages([scorePage("alpha", "Alpha", 80)]),
			hltb: hltbPages([hltbDetail({ id: "11", mainStoryHours: 12 })]),
			wikidata
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 1,
				processed: 1,
				mcUpdated: 1,
				hltbUpdated: 1
			})
		);
		assert.deepEqual(wikidata.calls, [
			{ rawgSlug: "alpha-slug", title: "Alpha" }
		]);
		assert.equal(
			(
				await GameExternal.findOne({
					where: { gameId: game.id, source: "hltb" }
				})
			)?.externalId,
			"11"
		);
	});

	for (const suffix of ["BLOCKED", "RATE_LIMITED", "PARSE_ERROR"]) {
		void it(`pauses the HLTB ID lookup on WIKIDATA_${suffix} and keeps going with Metacritic and known HLTB IDs`, async () => {
			await createCatalogGame("Alpha");
			await createCatalogGame("Bravo");
			const known = await createCatalogGame("Charlie");
			await linkExternal(known.id, "hltb", "c");
			const metacritic = metacriticPages([
				scorePage("alpha", "Alpha", 80),
				scorePage("bravo", "Bravo", 70),
				scorePage("charlie", "Charlie", 60)
			]);
			const wikidata = fakeWikidata(() =>
				providerError(`WIKIDATA_${suffix}`)
			);
			const hltb = hltbPages([
				hltbDetail({ id: "c", mainStoryHours: 5 })
			]);
			registerFakes({ metacritic, hltb, wikidata });

			const job = await runJob();

			assert.equal(job.status, "completed");
			assert.equal(
				job.result,
				report({
					candidates: 3,
					processed: 3,
					mcUpdated: 3,
					hltbUpdated: 1,
					hltb: [0, 0, 0, 1],
					hltbIdLookupPaused: {
						reason: `WIKIDATA_${suffix}`,
						skippedWithoutId: 1
					}
				})
			);
			assert.deepEqual(metacritic.calls, ["alpha", "bravo", "charlie"]);
			assert.equal(wikidata.calls.length, 1);
			assert.deepEqual(hltb.calls, ["c"]);
			assert.equal(
				(await GameTime.findOne({ where: { gameId: known.id } }))
					?.duration,
				5
			);
		});
	}

	void it("pauses the HLTB ID lookup after three Wikidata timeouts or request errors in a row", async () => {
		for (const title of ["Alpha", "Bravo", "Charlie", "Delta"])
			await createCatalogGame(title);
		const wikidata = fakeWikidata(({ title }) =>
			providerError(
				title === "Bravo"
					? "WIKIDATA_REQUEST_ERROR"
					: "WIKIDATA_TIMEOUT"
			)
		);
		registerFakes({
			metacritic: metacriticPages([]),
			hltb: hltbPages([]),
			wikidata
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 4,
				processed: 4,
				mc: [4, 0, 0, 0],
				hltb: [0, 0, 0, 3],
				hltbIdLookupPaused: {
					reason: "WIKIDATA_TIMEOUT (3 failures in a row)",
					skippedWithoutId: 1
				}
			})
		);
		assert.equal(wikidata.calls.length, 3);
	});

	void it("shows the HTTP status and the Retry-After that paused the HLTB ID lookup", async () => {
		await createCatalogGame("Alpha");
		registerFakes({
			metacritic: metacriticPages([]),
			hltb: hltbPages([]),
			wikidata: fakeWikidata(() =>
				rateLimitedWithDetail("WIKIDATA_RATE_LIMITED", 900_000)
			)
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.match(
			job.result ?? "",
			/\. HLTB ID lookup paused: WIKIDATA_RATE_LIMITED \(HTTP 429, Retry-After 900 s\), HLTB skipped without ID: 0$/
		);
	});

	void it("shows the HTTP status and the Retry-After that paused a source", async () => {
		await createCatalogGame("Alpha");
		registerFakes({
			metacritic: fakeMetacritic(() =>
				rateLimitedWithDetail("METACRITIC_RATE_LIMITED", 3_600_000)
			),
			hltb: hltbPages([])
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.match(
			job.result ?? "",
			/\. Metacritic paused: METACRITIC_RATE_LIMITED \(HTTP 429, Retry-After 3600 s\)\./
		);
	});

	void it("keeps going after an isolated Wikidata timeout", async () => {
		await createCatalogGame("Alpha");
		await createCatalogGame("Bravo", { code: "bravo-slug" });
		const wikidata = fakeWikidata(({ title }) =>
			title === "Alpha"
				? providerError("WIKIDATA_TIMEOUT")
				: [hltbCandidate({ hltbId: "22", rawgSlug: "bravo-slug" })]
		);
		registerFakes({
			metacritic: metacriticPages([]),
			hltb: hltbPages([hltbDetail({ id: "22", mainStoryHours: 5 })]),
			wikidata
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 2,
				processed: 2,
				hltbUpdated: 1,
				mc: [2, 0, 0, 0],
				hltb: [0, 0, 0, 1]
			})
		);
	});
});

void describe("POST /admin/jobs/populate-external-data — recently attempted games", () => {
	void it("remembers the games without data and skips them on the next run", async () => {
		const missing = await createCatalogGame("Alpha");
		const found = await createCatalogGame("Bravo");
		await linkExternal(found.id, "hltb", "b");
		const metacritic = metacriticPages([scorePage("bravo", "Bravo", 82)]);
		const hltb = hltbPages([hltbDetail({ id: "b", mainStoryHours: 7 })]);
		registerFakes({ metacritic, hltb });

		const first = await runJob();
		const second = await runJob();

		assert.equal(first.status, "completed");
		assert.equal(
			first.result,
			report({
				candidates: 2,
				processed: 2,
				mcUpdated: 1,
				hltbUpdated: 1,
				mc: [1, 0, 0, 0],
				hltb: [1, 0, 0, 0]
			})
		);
		assert.equal(second.status, "completed");
		assert.equal(
			second.result,
			report({
				candidates: 0,
				processed: 0,
				skipped: 1,
				recentlyAttempted: 1
			})
		);
		assert.deepEqual(metacritic.calls, ["alpha", "bravo"]);
		assert.equal(
			(await attemptOf(missing.id, "metacritic"))?.status,
			"not_found"
		);
		assert.equal(
			(await attemptOf(missing.id, "hltb"))?.status,
			"not_found"
		);
		assert.equal(await attemptOf(found.id, "metacritic"), null);
	});

	void it("retries a game once its wait is over, after the games never tried and oldest first", async () => {
		const longAgo = await createCatalogGame("Alpha");
		await createGameTime(longAgo.id, "hltb", 10);
		await createGameScore(longAgo.id, "igdb", 80);
		await recordAttempt(longAgo.id, "metacritic", "not_found", daysAgo(31));
		const recentNoData = await createCatalogGame("Bravo");
		await createGameTime(recentNoData.id, "hltb", 10);
		await createGameScore(recentNoData.id, "igdb", 80);
		await recordAttempt(
			recentNoData.id,
			"metacritic",
			"no_data",
			daysAgo(8)
		);
		const waiting = await createCatalogGame("Charlie");
		await createGameTime(waiting.id, "hltb", 10);
		await createGameScore(waiting.id, "igdb", 80);
		await recordAttempt(waiting.id, "metacritic", "not_found", daysAgo(10));
		const waitingFailure = await createCatalogGame("Delta");
		await createGameTime(waitingFailure.id, "hltb", 10);
		await createGameScore(waitingFailure.id, "igdb", 80);
		await recordAttempt(
			waitingFailure.id,
			"metacritic",
			"failed",
			daysAgo(2)
		);
		const neverTried = await createCatalogGame("Echo");
		await createGameTime(neverTried.id, "hltb", 10);
		await createGameScore(neverTried.id, "igdb", 80);
		const metacritic = metacriticPages([scorePage("bravo", "Bravo", 75)]);
		registerFakes({ metacritic, hltb: hltbPages([]) });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			job.result,
			report({
				candidates: 3,
				processed: 3,
				mcUpdated: 1,
				igdbUpdated: 0,
				recentlyAttempted: 2,
				mc: [2, 0, 0, 0]
			})
		);
		assert.deepEqual(metacritic.calls, ["echo", "alpha", "bravo"]);
		const retried = await attemptOf(longAgo.id, "metacritic");
		assert.ok(retried);
		assert.ok(retried.attemptedAt.getTime() > daysAgo(1).getTime());
		assert.equal(await attemptOf(recentNoData.id, "metacritic"), null);
	});

	void it("asks only for the source that is not waiting", async () => {
		const game = await createCatalogGame("Alpha");
		await linkExternal(game.id, "hltb", "a");
		await recordAttempt(game.id, "metacritic", "ambiguous", daysAgo(2));
		const metacritic = metacriticPages([scorePage("alpha", "Alpha", 80)]);
		const hltb = hltbPages([hltbDetail({ id: "a", mainStoryHours: 4 })]);
		registerFakes({ metacritic, hltb });

		const job = await runJob();

		assert.equal(
			job.result,
			report({ candidates: 1, processed: 1, hltbUpdated: 1 })
		);
		assert.deepEqual(metacritic.calls, []);
		assert.deepEqual(hltb.calls, ["a"]);
		assert.equal(
			(await attemptOf(game.id, "metacritic"))?.status,
			"ambiguous"
		);
	});

	for (const suffix of ["RATE_LIMITED", "BLOCKED"]) {
		void it(`does not hold back a game that hit METACRITIC_${suffix} and starts the next run with it`, async () => {
			const blocked = await createCatalogGame("Bravo");
			await createGameTime(blocked.id, "hltb", 10);
			await createGameScore(blocked.id, "igdb", 80);
			const before = await createCatalogGame("Alpha");
			await createGameTime(before.id, "hltb", 10);
			await createGameScore(before.id, "igdb", 80);
			await recordAttempt(
				before.id,
				"metacritic",
				"not_found",
				daysAgo(40)
			);
			let failing = true;
			const metacritic = fakeMetacritic(slug => {
				if (slug === "bravo" && failing)
					return providerError(`METACRITIC_${suffix}`);
				if (slug === "bravo") return scorePage("bravo", "Bravo", 70);
				return undefined;
			});
			registerFakes({ metacritic, hltb: hltbPages([]) });

			const first = await runJob();
			failing = false;
			const second = await runJob();

			assert.equal(first.status, "completed");
			assert.equal(await attemptOf(blocked.id, "metacritic"), null);
			assert.equal(second.status, "completed");
			assert.deepEqual(metacritic.calls, ["bravo", "bravo", "alpha"]);
			assert.equal(
				(
					await GameScore.findOne({
						where: { gameId: blocked.id, source: "metacritic" }
					})
				)?.score,
				70
			);
		});
	}

	void it("remembers a timeout as a failure of that game", async () => {
		const game = await createCatalogGame("Alpha");
		await createGameTime(game.id, "hltb", 10);
		registerFakes({
			metacritic: fakeMetacritic(() =>
				providerError("METACRITIC_TIMEOUT")
			),
			hltb: hltbPages([])
		});

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(
			(await attemptOf(game.id, "metacritic"))?.status,
			"failed"
		);
	});

	void it("does not hold back the HLTB lookup of games hit by a Wikidata failure or its pause", async () => {
		const first = await createCatalogGame("Alpha");
		const second = await createCatalogGame("Bravo");
		const metacritic = metacriticPages([
			scorePage("alpha", "Alpha", 80),
			scorePage("bravo", "Bravo", 70)
		]);
		const wikidata = fakeWikidata(() =>
			providerError("WIKIDATA_RATE_LIMITED")
		);
		registerFakes({ metacritic, hltb: hltbPages([]), wikidata });

		const job = await runJob();

		assert.equal(job.status, "completed");
		assert.equal(await attemptOf(first.id, "hltb"), null);
		assert.equal(await attemptOf(second.id, "hltb"), null);
	});

	void it("drops the attempts of a deleted game", async () => {
		const game = await createCatalogGame("Alpha");
		await recordAttempt(game.id, "metacritic", "not_found", daysAgo(1));

		await game.destroy();

		assert.equal(await ExternalDataAttempt.count(), 0);
	});
});
