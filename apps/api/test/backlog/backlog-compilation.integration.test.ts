import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { Activity } from "../../src/activity/activity.model";
import { Backlog } from "../../src/backlog/backlog.model";
import * as backlogService from "../../src/backlog/backlog.service";
import * as backlogProfileService from "../../src/backlog/services/backlog-profile.service";
import * as backlogRewindService from "../../src/backlog/services/backlog-rewind.service";
import * as backlogStatsService from "../../src/backlog/services/backlog-stats.service";
import { CompilationItem } from "../../src/compilation-items/compilation-item.model";
import * as franchisesService from "../../src/franchises/franchises.service";
import { type Game } from "../../src/games/game.model";
import { ListItem } from "../../src/list-items/list-item.model";
import * as listsService from "../../src/lists/lists.service";
import { UserFollower } from "../../src/user-followers/user-follower.model";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { postBulk } from "../helpers/bulk.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createGame,
	createList,
	createPlatform,
	createScoreSource,
	createUser
} from "../helpers/factories.helper";
import { countQueries } from "../helpers/query-counter.helper";

const BACKLOG_PATH = "/users/me/backlog";

useTestDatabase();

async function createCompilation(partCount = 2) {
	const compilation = await createGame();
	await compilation.update({ isCompilation: true });
	const parts: Game[] = [];
	for (let position = 0; position < partCount; position++) {
		const part = await createGame();
		await CompilationItem.create({
			parentGameId: compilation.id,
			childGameId: part.id,
			position
		});
		parts.push(part);
	}
	return { compilation, parts, platform: await createPlatform() };
}

type Compilation = Awaited<ReturnType<typeof createCompilation>>;

function addRun(
	owner: Account,
	{ compilation, platform }: Compilation,
	game: Game,
	overrides: Record<string, unknown> = {}
) {
	return Backlog.create({
		userId: owner.user.id,
		gameId: game.id,
		platformId: platform.id,
		status: "completed",
		score: 4,
		duration: 10,
		compilationGameId: compilation.id,
		...overrides
	});
}

function getPrompt(owner: Account, backlogId: string) {
	return api()
		.get(`${BACKLOG_PATH}/${backlogId}/compilation-prompt`)
		.set("Authorization", owner.authorization);
}

function postSummary(owner: Account, backlogId: string) {
	return api()
		.post(`${BACKLOG_PATH}/${backlogId}/compilation-summary`)
		.set("Authorization", owner.authorization);
}

function patchRun(owner: Account, backlogId: string, body: object) {
	return api()
		.patch(`${BACKLOG_PATH}/${backlogId}`)
		.set("Authorization", owner.authorization)
		.send(body);
}

function getOwn(owner: Account, path: string, query: object = {}) {
	return api()
		.get(path)
		.query(query)
		.set("Authorization", owner.authorization);
}

interface SerializedRun {
	id: string;
	realDuration: number | null;
	isCompilationSummary: boolean;
	compilationPartsCount: number | null;
}

function findRun(runs: SerializedRun[], id: string) {
	const run = runs.find(entry => entry.id === id);
	assert.ok(run, `run ${id} is missing`);
	return run;
}

function countSummaries(owner: Account) {
	return Backlog.count({
		where: { userId: owner.user.id, isCompilationSummary: true }
	});
}

async function createFinishedCompilation(
	runOverrides: Record<string, unknown>[] = [
		{
			realDuration: 10,
			startedAt: "2026-01-01",
			finishedAt: "2026-01-10"
		},
		{
			realDuration: 5.5,
			startedAt: "2026-02-01",
			finishedAt: "2026-02-20"
		}
	]
) {
	const owner = await createUserWithSession("premium");
	const compilation = await createCompilation(runOverrides.length);
	const runs: Backlog[] = [];
	for (const [index, overrides] of runOverrides.entries())
		runs.push(
			await addRun(
				owner,
				compilation,
				compilation.parts[index]!,
				overrides
			)
		);
	return { owner, compilation, runs, lastRun: runs.at(-1)! };
}

async function createSummary() {
	const scenario = await createFinishedCompilation();
	const response = await postSummary(scenario.owner, scenario.lastRun.id);
	assert.equal(response.status, 201);
	return { ...scenario, summary: response.body.data.backlog };
}

void describe("GET /users/me/backlog/:backlogId/compilation-prompt", () => {
	void it("suggests the next part on the platform of the finished run", async () => {
		const owner = await createUserWithSession();
		const compilation = await createCompilation(3);
		const run = await addRun(owner, compilation, compilation.parts[0]!);

		const response = await getPrompt(owner, run.id);

		assert.equal(response.status, 200);
		const next = compilation.parts[1]!;
		assert.deepEqual(response.body.data.prompt, {
			type: "next",
			compilation: {
				id: compilation.compilation.id,
				code: compilation.compilation.code,
				title: compilation.compilation.title,
				coverUrl: null,
				backgroundUrl: null
			},
			platform: {
				id: compilation.platform.id,
				name: compilation.platform.name
			},
			game: {
				id: next.id,
				code: next.code,
				title: next.title,
				coverUrl: null,
				backgroundUrl: null
			}
		});
	});

	void it("offers to finish with the totals of the last run of each part", async () => {
		const { owner, compilation, lastRun } =
			await createFinishedCompilation();
		await addRun(owner, compilation, compilation.parts[0]!, {
			realDuration: 99,
			finishedAt: "2020-01-01",
			compilationGameId: null
		});

		const { body } = await getPrompt(owner, lastRun.id);

		const { prompt } = body.data;
		assert.equal(prompt.type, "finish");
		assert.equal(prompt.totalHours, 15.5);
		assert.equal(prompt.startedAt, "2026-01-01");
		assert.equal(prompt.finishedAt, "2026-02-20");
		assert.equal(prompt.isPublic, true);
		assert.deepEqual(
			prompt.parts.map(
				(part: { game: { id: string }; realDuration: number }) => [
					part.game.id,
					part.realDuration
				]
			),
			[
				[compilation.parts[0]!.id, 10],
				[compilation.parts[1]!.id, 5.5]
			]
		);
	});

	void it("counts loose runs but not runs linked to another compilation", async () => {
		const owner = await createUserWithSession();
		const compilation = await createCompilation(2);
		const other = await createCompilation(1);
		const run = await addRun(owner, compilation, compilation.parts[1]!);
		const elsewhere = await addRun(
			owner,
			compilation,
			compilation.parts[0]!,
			{ compilationGameId: other.compilation.id }
		);

		assert.equal((await getPrompt(owner, run.id)).body.data.prompt, null);

		await elsewhere.update({ compilationGameId: null });
		assert.equal(
			(await getPrompt(owner, run.id)).body.data.prompt.type,
			"finish"
		);
	});

	void it("ignores inactive parts and the runs of other users", async () => {
		const owner = await createUserWithSession();
		const stranger = await createUserWithSession();
		const compilation = await createCompilation(3);
		const run = await addRun(owner, compilation, compilation.parts[0]!);
		await compilation.parts[1]!.update({ isActive: false });
		await addRun(stranger, compilation, compilation.parts[2]!);

		const { body } = await getPrompt(owner, run.id);

		assert.equal(body.data.prompt.game.id, compilation.parts[2]!.id);
	});

	void it("answers null for unlinked, unfinished and summary runs", async () => {
		const { owner, compilation, summary } = await createSummary();
		const loose = await addRun(owner, compilation, compilation.parts[0]!, {
			compilationGameId: null
		});
		const playing = await addRun(
			owner,
			compilation,
			compilation.parts[0]!,
			{ status: "playing" }
		);

		for (const id of [loose.id, playing.id, summary.id]) {
			const response = await getPrompt(owner, id);
			assert.equal(response.status, 200);
			assert.equal(response.body.data.prompt, null);
		}
	});

	void it("answers null when the compilation was dissolved after linking the run", async () => {
		const { owner, compilation, lastRun } =
			await createFinishedCompilation();
		await compilation.compilation.update({ isCompilation: false });

		assert.equal(
			(await getPrompt(owner, lastRun.id)).body.data.prompt,
			null
		);
	});

	void it("answers 404 for a foreign or missing run, 422 for garbage and 401 with an invalid token", async () => {
		const { lastRun } = await createFinishedCompilation();
		const stranger = await createUserWithSession();

		for (const id of [lastRun.id, randomUUID()]) {
			const response = await getPrompt(stranger, id);
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "BACKLOG_NOT_FOUND");
			assert.equal((await postSummary(stranger, id)).status, 404);
		}
		assert.equal((await getPrompt(stranger, "nope")).status, 422);
		const anonymous = await api()
			.get(`${BACKLOG_PATH}/${lastRun.id}/compilation-prompt`)
			.set("Authorization", "Bearer invalid");
		assert.equal(anonymous.status, 401);
	});
});

void describe("POST /users/me/backlog/:backlogId/compilation-summary", () => {
	void it("creates a completed summary with the stored dates and the summed hours", async () => {
		const { compilation, summary } = await createSummary();

		assert.equal(summary.status, "completed");
		assert.equal(summary.isCompilationSummary, true);
		assert.equal(summary.compilationPartsCount, 2);
		assert.equal(summary.realDuration, 15.5);
		assert.equal(summary.score, null);
		assert.equal(summary.duration, null);
		assert.equal(summary.startedAt, "2026-01-01");
		assert.equal(summary.finishedAt, "2026-02-20");
		assert.equal(summary.isPublic, true);
		assert.equal(summary.compilationGame, null);
		assert.equal(summary.game.id, compilation.compilation.id);
		assert.equal(summary.platform.id, compilation.platform.id);

		const stored = await Backlog.findByPk(summary.id);
		assert.equal(stored?.realDuration, null);
	});

	void it("creates a single summary for simultaneous clicks from two tabs and two parts", async () => {
		const { owner, runs } = await createFinishedCompilation();

		const responses = await Promise.all(
			[runs[0]!, runs[1]!, runs[1]!, runs[0]!].map(run =>
				postSummary(owner, run.id)
			)
		);

		assert.deepEqual(
			responses.map(response => response.status).sort(),
			[201, 409, 409, 409]
		);
		for (const response of responses.filter(({ status }) => status === 409))
			assert.equal(
				response.body.type,
				"COMPILATION_SUMMARY_NOT_AVAILABLE"
			);
		assert.equal(await countSummaries(owner), 1);
	});

	void it("lets the database reject a second summary written behind the lock", async () => {
		const { owner, compilation } = await createSummary();

		await assert.rejects(
			addRun(owner, compilation, compilation.compilation, {
				compilationGameId: null,
				isCompilationSummary: true
			}),
			{ name: "SequelizeUniqueConstraintError" }
		);
	});

	void it("is not available once the compilation was logged by hand", async () => {
		const { owner, compilation, lastRun } =
			await createFinishedCompilation();
		await addRun(owner, compilation, compilation.compilation, {
			status: "not_started",
			compilationGameId: null
		});

		const response = await postSummary(owner, lastRun.id);

		assert.equal(response.status, 409);
		assert.equal(await countSummaries(owner), 0);
	});

	void it("is not available when a part was reopened after the prompt was shown", async () => {
		const { owner, runs, lastRun } = await createFinishedCompilation();
		assert.equal(
			(await getPrompt(owner, lastRun.id)).body.data.prompt.type,
			"finish"
		);
		await patchRun(owner, runs[0]!.id, { status: "playing" });

		assert.equal((await postSummary(owner, lastRun.id)).status, 409);
	});

	void it("can be created again after deleting it", async () => {
		const { owner, lastRun, summary } = await createSummary();
		const removed = await api()
			.delete(`${BACKLOG_PATH}/${summary.id}`)
			.set("Authorization", owner.authorization);

		assert.equal(removed.status, 204);
		assert.equal((await postSummary(owner, lastRun.id)).status, 201);
	});

	void it("is private when any part is private and keeps missing dates and hours null", async () => {
		const { owner, lastRun } = await createFinishedCompilation([
			{ isPublic: false },
			{}
		]);

		const { body } = await postSummary(owner, lastRun.id);

		assert.equal(body.data.backlog.isPublic, false);
		assert.equal(body.data.backlog.startedAt, null);
		assert.equal(body.data.backlog.finishedAt, null);
		assert.equal(body.data.backlog.realDuration, null);
	});

	void it("records no activity", async () => {
		const { owner } = await createSummary();

		assert.equal(
			await Activity.count({ where: { userId: owner.user.id } }),
			0
		);
	});
});

void describe("compilation summary hours", () => {
	void it("returns the same sum in every place that lists the run", async () => {
		const { owner, summary } = await createSummary();
		const { username } = owner.user;
		const visitor = await createUserWithSession();

		const own = await getOwn(owner, BACKLOG_PATH);
		const publicList = await api().get(`/users/${username}/backlog`);
		const visitorCompletions = await getOwn(
			visitor,
			`/users/${username}/completions`
		);
		const highlights = await getOwn(owner, `/users/${username}/highlights`);
		const profile = await getOwn(owner, `/users/${username}`);

		for (const runs of [
			own.body.data.backlog,
			publicList.body.data.backlog,
			visitorCompletions.body.data.completions,
			highlights.body.data.highlights.recent,
			profile.body.data.backlogs
		]) {
			const run = findRun(runs, summary.id);
			assert.equal(run.realDuration, 15.5);
			assert.equal(run.isCompilationSummary, true);
			assert.equal(run.compilationPartsCount, 2);
		}

		const [exported] = await backlogService.findBacklogForExport(
			owner.user.id,
			{ game_id: summary.game.id }
		);
		assert.equal(exported?.realDuration, 15.5);
		const personalData = await backlogService.findBacklogForDataExport(
			owner.user.id
		);
		assert.equal(
			personalData.find(run => run.id === summary.id)?.realDuration,
			15.5
		);
	});

	void it("marks ordinary runs as not being a summary", async () => {
		const { owner, runs } = await createSummary();

		const { body } = await getOwn(owner, BACKLOG_PATH);

		const run = findRun(body.data.backlog, runs[0]!.id);
		assert.equal(run.realDuration, 10);
		assert.equal(run.isCompilationSummary, false);
		assert.equal(run.compilationPartsCount, null);
	});

	void it("follows edits, replays, deletions and changes to the parts", async () => {
		const { owner, compilation, runs, summary } = await createSummary();
		const readSummary = async () => {
			const { body } = await getOwn(owner, BACKLOG_PATH);
			return findRun(body.data.backlog, summary.id);
		};

		await patchRun(owner, runs[0]!.id, { realDuration: 20 });
		assert.equal((await readSummary()).realDuration, 25.5);

		const replay = await addRun(owner, compilation, compilation.parts[0]!, {
			realDuration: 3,
			finishedAt: "2026-06-01"
		});
		assert.equal((await readSummary()).realDuration, 8.5);

		await replay.destroy();
		await patchRun(owner, runs[0]!.id, { status: "playing" });
		assert.equal((await readSummary()).realDuration, 5.5);

		await runs[1]!.destroy();
		assert.equal((await readSummary()).realDuration, null);

		await CompilationItem.destroy({
			where: { childGameId: compilation.parts[1]!.id }
		});
		assert.equal((await readSummary()).compilationPartsCount, 1);
	});

	void it("sorts and filters by the summed hours", async () => {
		const { owner, runs, summary } = await createSummary();
		const idsFor = async (query: object) => {
			const { body } = await getOwn(owner, BACKLOG_PATH, query);
			return body.data.backlog.map((run: SerializedRun) => run.id);
		};

		assert.deepEqual(
			await idsFor({ sort_by: "realDuration", sort_order: "desc" }),
			[summary.id, runs[0]!.id, runs[1]!.id]
		);
		const filtered = await getOwn(owner, BACKLOG_PATH, {
			min_real_duration: 12,
			max_real_duration: 16
		});
		assert.equal(filtered.body.data.total, 1);
		assert.equal(filtered.body.data.backlog[0].id, summary.id);
		assert.deepEqual(await idsFor({ max_real_duration: 6 }), [runs[1]!.id]);
	});

	void it("does not add queries per summary in a page", async () => {
		const { owner } = await createSummary();
		const loadPage = () =>
			backlogService.findBacklogByUserId(owner.user.id, {});
		const withOneSummary = await countQueries(loadPage);

		for (let index = 0; index < 3; index++) {
			const compilation = await createCompilation(2);
			await addRun(owner, compilation, compilation.compilation, {
				compilationGameId: null,
				isCompilationSummary: true
			});
		}

		assert.equal(await countQueries(loadPage), withOneSummary);
	});
});

void describe("compilation summary in metrics", () => {
	void it("adds nothing to the counts, hours and highlights", async () => {
		const { owner, summary } = await createSummary();
		const { id: userId, username } = owner.user;
		await patchRun(owner, summary.id, { userRating: 5 });

		const counts = await backlogStatsService.countBacklogByStatus(userId);
		assert.equal(counts.total, 2);
		assert.equal(counts.completed, 2);
		const cards = await backlogStatsService.countBacklogByStatusForUsers([
			{ userId, publicOnly: true }
		]);
		assert.equal(cards.get(userId)?.total, 2);

		const stats = await backlogStatsService.computeBacklogStats(userId, {});
		assert.equal(stats.totalEntries, 2);
		assert.equal(stats.totalRealHours, 15.5);
		assert.equal(stats.longestPlayed?.value, 10);
		assert.equal(stats.highestRated, null);
		assert.equal(
			stats.completionsByMonth.reduce((sum, { count }) => sum + count, 0),
			2
		);

		const highlights = await getOwn(
			owner,
			`/users/${username}/highlights`,
			{ year: 2026, month: 2 }
		);
		assert.equal(highlights.body.data.highlights.month.completedCount, 1);
		assert.equal(highlights.body.data.highlights.month.highestRated, null);
	});

	void it("stays out of the Rewind", async () => {
		const { owner, runs } = await createSummary();
		const { id: userId } = owner.user;
		const [firstRun] = runs;
		await Backlog.update(
			{ createdAt: new Date("2026-03-01T12:00:00Z") },
			{ where: { id: firstRun!.id }, silent: true }
		);
		await Backlog.update(
			{ createdAt: new Date("2026-05-01T12:00:00Z") },
			{
				where: { userId, isCompilationSummary: true },
				silent: true
			}
		);

		const dated = await backlogRewindService.findDatedRunsByUserId(userId, {
			publicOnly: false
		});
		assert.deepEqual(
			dated.map(run => run.id).sort(),
			runs.map(run => run.id).sort()
		);
		const added = await backlogRewindService.countRunsAddedByMonth(
			userId,
			2026,
			{ publicOnly: false }
		);
		assert.equal(added[4], 0);
	});

	void it("stays out of comparisons and community durations", async () => {
		const { owner, compilation, summary } = await createSummary();
		const { id: userId } = owner.user;
		const compilationId = compilation.compilation.id;
		await Backlog.update(
			{ realDuration: 50 },
			{ where: { id: summary.id } }
		);
		const compared = await backlogProfileService.findGameEntriesByStatus(
			userId,
			"completed",
			false
		);
		assert.equal(
			compared.some(run => run.gameId === compilationId),
			false
		);
		assert.equal(
			(await backlogService.findAggregatedRealDurationsByGame()).some(
				row => row.gameId === compilationId
			),
			false
		);
		const durations = await backlogService.findLatestCompletedDurations([
			{ userId, gameId: compilationId }
		]);
		assert.equal(durations.size, 0);
	});

	void it("keeps counting a compilation logged by hand as a single run", async () => {
		const owner = await createUserWithSession();
		const compilation = await createCompilation(2);
		await addRun(owner, compilation, compilation.compilation, {
			compilationGameId: null,
			realDuration: 30
		});

		const stats = await backlogStatsService.computeBacklogStats(
			owner.user.id,
			{}
		);
		assert.equal(stats.totalEntries, 1);
		assert.equal(stats.totalRealHours, 30);
	});
});

void describe("compilation summary in lists and franchises", () => {
	void it("completes the compilation with its summed hours and moves the progress", async () => {
		const { owner, compilation } = await createSummary();
		const { id: userId } = owner.user;
		const gameId = compilation.compilation.id;
		const source = await createScoreSource();
		const list = await createList(userId, source.code);
		await ListItem.create({ listId: list.id, gameId, position: 1 });

		const summaries = await listsService.getBacklogSummaryMap(
			[gameId],
			userId
		);
		assert.deepEqual(summaries.get(gameId), {
			status: "completed",
			realDuration: 15.5,
			personalRatio: null
		});
		assert.deepEqual(await listsService.getListProgress(list.id, userId), {
			completed: 1,
			total: 1
		});
		const progress = await listsService.getListsProgress([list.id], userId);
		assert.deepEqual(progress.get(list.id), { completed: 1, total: 1 });
		const statuses = await franchisesService.findBacklogStatusByGameId(
			userId,
			[gameId]
		);
		assert.equal(statuses.get(gameId), "completed");
	});
});

void describe("compilation summary privacy", () => {
	void it("drops the hours of a part made private for visitors but not for the owner", async () => {
		const { owner, compilation, runs, summary } = await createSummary();
		const { id: userId, username } = owner.user;
		const visitor = await createUserWithSession();
		const readHours = async (account: Account) => {
			const paths = {
				backlog: `/users/${username}/backlog`,
				completions: `/users/${username}/completions`,
				highlights: `/users/${username}/highlights`,
				profile: `/users/${username}`
			};
			const backlog = await getOwn(account, paths.backlog);
			const completions = await getOwn(account, paths.completions);
			const highlights = await getOwn(account, paths.highlights);
			const profile = await getOwn(account, paths.profile);
			return [
				backlog.body.data.backlog,
				completions.body.data.completions,
				highlights.body.data.highlights.recent,
				profile.body.data.backlogs
			].map(list => findRun(list, summary.id).realDuration);
		};
		assert.deepEqual(await readHours(visitor), [15.5, 15.5, 15.5, 15.5]);

		await patchRun(owner, runs[0]!.id, { isPublic: false });

		assert.deepEqual(await readHours(visitor), [5.5, 5.5, 5.5, 5.5]);
		assert.deepEqual(await readHours(owner), [15.5, 15.5, 15.5, 15.5]);
		const gameId = compilation.compilation.id;
		const hoursInList = async (publicOnly: boolean) =>
			(
				await listsService.getBacklogSummaryMap(
					[gameId],
					userId,
					publicOnly
				)
			).get(gameId)?.realDuration;
		assert.equal(await hoursInList(true), 5.5);
		assert.equal(await hoursInList(false), 15.5);

		await patchRun(owner, runs[1]!.id, { isPublic: false });
		assert.deepEqual(await readHours(visitor), [null, null, null, null]);
	});

	void it("does not reveal the private hours by sorting or filtering", async () => {
		const { owner, compilation, runs, summary } = await createSummary();
		await patchRun(owner, runs[0]!.id, { isPublic: false });
		const other = await addRun(owner, compilation, await createGame(), {
			compilationGameId: null,
			realDuration: 8
		});
		const path = `/users/${owner.user.username}/backlog`;
		const visitor = await createUserWithSession();
		const idsFor = async (account: Account, query: object) => {
			const { body } = await getOwn(account, path, query);
			return body.data.backlog.map((run: SerializedRun) => run.id);
		};
		const sort = { sort_by: "realDuration", sort_order: "desc" };
		const longOnly = { min_real_duration: 12 };

		assert.equal((await idsFor(visitor, sort))[0], other.id);
		assert.deepEqual(await idsFor(visitor, longOnly), []);
		assert.equal((await idsFor(owner, sort))[0], summary.id);
		assert.deepEqual(await idsFor(owner, longOnly), [summary.id]);
	});
});

void describe("compilation summary in the export", () => {
	void it("flags the summary so its hours can be left out", async () => {
		const { owner, summary } = await createSummary();

		const { status, body } = await getOwn(
			owner,
			`${BACKLOG_PATH}/export`
		).set("Accept", "application/json");

		assert.equal(status, 200);
		const rows = body as {
			gameTitle: string;
			realDuration: number;
			isCompilationSummary: boolean;
		}[];
		assert.equal(rows.length, 3);
		const [flagged, ...rest] = rows.filter(row => row.isCompilationSummary);
		assert.equal(rest.length, 0);
		assert.equal(flagged?.gameTitle, summary.game.title);
		assert.equal(flagged?.realDuration, 15.5);
	});
});

void describe("compilation summary edits", () => {
	void it("accepts rating, notes and visibility without storing the summed hours", async () => {
		const { owner, summary } = await createSummary();

		const response = await patchRun(owner, summary.id, {
			userRating: 4.5,
			notes: "Great trilogy",
			isPublic: false
		});

		assert.equal(response.status, 200);
		const { backlog } = response.body.data;
		assert.equal(backlog.userRating, 4.5);
		assert.equal(backlog.notes, "Great trilogy");
		assert.equal(backlog.isPublic, false);
		assert.equal(backlog.realDuration, 15.5);
		assert.equal(backlog.compilationPartsCount, 2);
		const stored = await Backlog.findByPk(summary.id);
		assert.equal(stored?.realDuration, null);
	});

	void it("rejects any other field without applying the allowed ones", async () => {
		const { owner, compilation, summary } = await createSummary();
		const lockedChanges = [
			{ status: "playing" },
			{ status: "completed" },
			{ startedAt: null },
			{ finishedAt: "2026-12-01" },
			{ realDuration: 5 },
			{ score: 3 },
			{ duration: 3 },
			{ compilationGameId: compilation.compilation.id }
		];

		for (const change of lockedChanges) {
			const response = await patchRun(owner, summary.id, {
				notes: "sneaky",
				...change
			});
			assert.equal(response.status, 409);
			assert.equal(response.body.type, "COMPILATION_SUMMARY_LOCKED");
		}
		const stored = await Backlog.findByPk(summary.id);
		assert.equal(stored?.notes ?? null, null);
		assert.equal(stored?.status, "completed");
	});

	void it("skips the summary in a bulk edit and updates the rest", async () => {
		const { owner, runs, summary } = await createSummary();
		const missingId = randomUUID();

		const response = await postBulk(
			`${BACKLOG_PATH}/bulk`,
			owner.authorization,
			"update",
			{
				ids: [summary.id, runs[0]!.id, missingId],
				changes: { status: "abandoned", isPublic: false }
			}
		);

		assert.equal(response.status, 200);
		assert.deepEqual(response.body.data.succeeded, [runs[0]!.id]);
		assert.deepEqual(response.body.data.skipped, [
			{ id: missingId, code: "BACKLOG_NOT_FOUND" },
			{ id: summary.id, code: "COMPILATION_SUMMARY_LOCKED" }
		]);
		const stored = await Backlog.findByPk(summary.id);
		assert.equal(stored?.status, "completed");
		assert.equal(stored?.isPublic, true);
	});

	void it("includes the summary in a bulk edit of rating or visibility and in a bulk delete", async () => {
		const { owner, summary } = await createSummary();
		const send = (action: string, body: object) =>
			postBulk(`${BACKLOG_PATH}/bulk`, owner.authorization, action, {
				ids: [summary.id],
				...body
			});

		const updated = await send("update", {
			changes: { userRating: 4, isPublic: false }
		});
		assert.deepEqual(updated.body.data.succeeded, [summary.id]);
		const deleted = await send("delete", {});
		assert.deepEqual(deleted.body.data.succeeded, [summary.id]);
	});

	void it("cannot enter Up Next", async () => {
		const { owner, summary } = await createSummary();

		const response = await postBulk(
			"/users/me/queue/bulk",
			owner.authorization,
			"add",
			{ backlogIds: [summary.id] }
		);

		assert.deepEqual(response.body.data.succeeded, []);
		assert.deepEqual(response.body.data.skipped, [
			{ id: summary.id, code: "QUEUE_BACKLOG_NOT_STARTED" }
		]);
	});

	void it("cannot be shared in co-op from either side", async () => {
		const { owner, compilation, summary } = await createSummary();
		const friend = await createUserWithSession();
		await UserFollower.bulkCreate([
			{ followerId: owner.user.id, followingId: friend.user.id },
			{ followerId: friend.user.id, followingId: owner.user.id }
		]);
		const friendRun = await addRun(
			friend,
			compilation,
			compilation.compilation,
			{ compilationGameId: null }
		);
		const tag = (account: Account, runId: string, body: object) =>
			api()
				.post(`${BACKLOG_PATH}/${runId}/coop`)
				.set("Authorization", account.authorization)
				.send(body);

		const fromSummary = await tag(owner, summary.id, {
			userId: friend.user.id
		});
		assert.equal(fromSummary.status, 409);
		assert.equal(fromSummary.body.type, "COMPILATION_SUMMARY_LOCKED");

		const candidates = await getOwn(
			friend,
			`${BACKLOG_PATH}/${friendRun.id}/coop/candidates`,
			{ userId: owner.user.id }
		);
		assert.deepEqual(candidates.body.data.candidates, []);
		const intoSummary = await tag(friend, friendRun.id, {
			userId: owner.user.id,
			targetBacklogId: summary.id
		});
		assert.equal(intoSummary.status, 404);
		assert.equal((await Backlog.findByPk(summary.id))?.coopRunId, null);
	});

	void it("allows a summary per user for the same compilation", async () => {
		const { compilation } = await createSummary();
		const other = await createUser();

		await Backlog.create({
			userId: other.id,
			gameId: compilation.compilation.id,
			platformId: compilation.platform.id,
			status: "completed",
			isCompilationSummary: true
		});
	});
});
