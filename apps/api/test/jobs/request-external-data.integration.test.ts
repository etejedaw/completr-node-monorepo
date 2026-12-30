import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { ExternalDataAttempt } from "../../src/external-data-attempts/external-data-attempt.model";
import { Game } from "../../src/games/game.model";
import { registerExternalDataSources } from "../../src/games/services/external-data-sources.service";
import { Job } from "../../src/jobs/job.model";
import { NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT } from "../../src/jobs/jobs.constants";
import * as jobsService from "../../src/jobs/jobs.service";
import {
	createCatalogGame,
	deferred,
	fakeHltb,
	fakeMetacritic,
	linkExternal,
	providerError,
	registerFakes
} from "../games/external-data-fakes.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { eventually } from "../helpers/eventually.helper";
import { createScoreSource } from "../helpers/factories.helper";

useTestDatabase(async () => {
	await createScoreSource({ code: "metacritic", scale: 100 });
	const game = await createCatalogGame("Alpha");
	await linkExternal(game.id, "hltb", "alpha");
});

afterEach(() => registerExternalDataSources({}));

void describe("requestPopulateExternalData", () => {
	void it("fails without sources and starts no job", async () => {
		await assert.rejects(jobsService.requestPopulateExternalData());
		assert.equal(await Job.count(), 0);
	});

	void it("runs again once after the active run, however many times it is requested", async () => {
		const gate = deferred<null>();
		registerFakes({
			metacritic: fakeMetacritic(async () => {
				await gate.promise;
				throw providerError("METACRITIC_NOT_FOUND");
			}),
			hltb: fakeHltb(() => providerError("HLTB_NOT_FOUND"))
		});
		const first = await jobsService.startPopulateExternalData();

		const requests = [1, 2, 3].map(() =>
			jobsService.requestPopulateExternalData()
		);
		assert.equal(await Job.count(), 1);
		gate.resolve(null);
		await Promise.all(requests);

		assert.equal(await Job.count(), 2);
		await first.outcome;
		await eventually(async () =>
			assert.equal(await Job.count({ where: { status: "running" } }), 0)
		);
	});

	void it("stops at the nightly limit and leaves the rest for the nightly run", async () => {
		await ExternalDataAttempt.destroy({ where: {} });
		await Game.bulkCreate(
			Array.from(
				{ length: NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT + 5 },
				(_, index) => ({
					title: `Limit ${index}`,
					code: `limit-${index}`
				})
			)
		);
		const metacritic = fakeMetacritic(() =>
			providerError("METACRITIC_NOT_FOUND")
		);
		registerFakes({
			metacritic,
			hltb: fakeHltb(() => providerError("HLTB_NOT_FOUND"))
		});

		await jobsService.requestPopulateExternalData();
		await eventually(async () =>
			assert.equal(await Job.count({ where: { status: "running" } }), 0)
		);

		assert.equal(
			new Set(metacritic.calls).size,
			NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT
		);
	});
});
