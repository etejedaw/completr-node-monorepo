import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { GameExternal } from "../../src/game-external/game-external.model";
import * as gamesService from "../../src/games/games.service";
import {
	type CatalogedExternalGame,
	type ExternalIdResolver
} from "../../src/games/games-external-data.interface";
import { Job } from "../../src/jobs/job.model";
import * as jobsService from "../../src/jobs/jobs.service";
import {
	createCatalogGame,
	deferred,
	providerError
} from "../games/external-data-fakes.helper";
import { truncateAllTables, useTestDatabase } from "../helpers/database.helper";

useTestDatabase();

beforeEach(truncateAllTables);

afterEach(() => {
	gamesService.registerExternalDataSources({});
});

function catalogedGame(slug: string): CatalogedExternalGame {
	return {
		itemId: `Q-${slug}`,
		labels: [],
		releaseYear: null,
		rawgSlugs: [slug],
		externalIds: {
			hltb: ["101"],
			opencritic: ["202"],
			steam: ["303"],
			metacritic: [slug]
		}
	};
}

function registerResolver(
	findGamesByRawgSlugs: ExternalIdResolver["findGamesByRawgSlugs"],
	findGamesByTitles: ExternalIdResolver["findGamesByTitles"] = () =>
		Promise.resolve([])
) {
	gamesService.registerExternalDataSources({
		externalIdResolver: { findGamesByRawgSlugs, findGamesByTitles }
	});
}

void describe("startCompleteExternalIds", () => {
	void it("saves the ids and leaves the counts in the job", async () => {
		const game = await createCatalogGame("Alpha");
		registerResolver(() => Promise.resolve([catalogedGame(game.code)]));

		const { job, outcome } = await jobsService.startCompleteExternalIds();
		const run = await outcome;

		assert.equal(run?.status, "completed");
		assert.equal(
			(await Job.findByPk(job.id))?.result,
			"Candidates: 1, Processed: 1, Not found: 0. IDs added: HLTB 1, OpenCritic 1, Steam 1, Metacritic 1. Ambiguous: HLTB 0, OpenCritic 0, Steam 0, Metacritic 0"
		);
		assert.equal(
			await GameExternal.count({ where: { gameId: game.id } }),
			4
		);
	});

	void it("ends as failed with the reason when Wikidata blocks the search", async () => {
		await createCatalogGame("Alpha");
		registerResolver(() =>
			Promise.reject(providerError("WIKIDATA_BLOCKED"))
		);

		const { job, outcome } = await jobsService.startCompleteExternalIds();
		const run = await outcome;

		assert.equal(run?.status, "failed");
		const stored = await Job.findByPk(job.id);
		assert.equal(stored?.status, "failed");
		assert.match(
			stored?.result ?? "",
			/^Candidates: 1, .*Stopped: .*WIKIDATA_BLOCKED/
		);
	});

	void it("returns the active job on a double start", async () => {
		await createCatalogGame("Alpha");
		const answer = deferred<CatalogedExternalGame[]>();
		registerResolver(() => answer.promise);

		const [first, second] = await Promise.all([
			jobsService.startCompleteExternalIds(),
			jobsService.startCompleteExternalIds()
		]);
		answer.resolve([]);
		await (first.outcome ?? second.outcome);

		assert.equal(first.job.id, second.job.id);
		assert.equal([first, second].filter(run => run.started).length, 1);
		assert.equal(await Job.count(), 1);
	});

	void it("stays cancelled and stops searching when an admin cancels midway", async () => {
		await createCatalogGame("Alpha");
		const answer = deferred<CatalogedExternalGame[]>();
		let titleSearches = 0;
		registerResolver(
			() => answer.promise,
			() => {
				titleSearches++;
				return Promise.resolve([]);
			}
		);

		const { job, outcome } = await jobsService.startCompleteExternalIds();
		await jobsService.cancelJob(job.id);
		answer.resolve([]);
		const run = await outcome;

		assert.equal(run?.status, "cancelled");
		assert.equal(titleSearches, 0);
		const stored = await Job.findByPk(job.id);
		assert.equal(stored?.status, "cancelled");
		assert.match(stored?.result ?? "", /^Cancelled\. Candidates: 1/);
	});

	void it("creates no job when the resolver is not registered", async () => {
		await assert.rejects(jobsService.startCompleteExternalIds());

		assert.equal(await Job.count(), 0);
	});
});
