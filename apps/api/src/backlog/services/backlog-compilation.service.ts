import { Op, type Transaction } from "sequelize";

import { rethrowSequelizeError } from "../../common/errors/sequelize-error.mapper";
import { sequelize } from "../../database/sequelize.database";
import * as gamesService from "../../games/games.service";
import * as platformsService from "../../platforms/platforms.service";
import * as queueService from "../../queue/queue.service";
import { BACKLOG_PLATFORM_ATTRS } from "../backlog.constants";
import { Backlog } from "../backlog.model";
import * as backlogService from "../backlog.service";
import { type CompilationPartRun } from "../backlog-compilation.interface";
import { type CompilationPrompt } from "../backlog-compilation.types";
import * as backlogServiceError from "../errors/backlog.service-error";
import { calculateCompilationTotals } from "../utils/calculate-compilation-totals.util";
import { decideCompilationPrompt } from "../utils/decide-compilation-prompt.util";

const PART_RUN_ATTRS = [
	"id",
	"gameId",
	"status",
	"startedAt",
	"finishedAt",
	"realDuration",
	"isPublic",
	"createdAt"
];

async function findOwnedRun(
	id: string,
	userId: string,
	transaction?: Transaction
) {
	const run = await Backlog.findOne({
		where: { id, userId },
		include: [
			platformsService.platformInclude({
				attributes: BACKLOG_PLATFORM_ATTRS
			})
		],
		transaction
	});
	if (!run) throw backlogServiceError.notFoundError();
	return run;
}

async function findPartRuns(
	userId: string,
	compilationGameId: string,
	partGameIds: string[],
	transaction?: Transaction
) {
	return (await Backlog.findAll({
		where: {
			userId,
			gameId: partGameIds,
			compilationGameId: { [Op.or]: [null, compilationGameId] }
		},
		attributes: PART_RUN_ATTRS,
		raw: true,
		transaction
	})) as unknown as CompilationPartRun[];
}

async function hasRunOfGame(
	userId: string,
	gameId: string,
	transaction?: Transaction
) {
	return (
		(await Backlog.count({ where: { userId, gameId }, transaction })) > 0
	);
}

async function resolvePrompt(
	run: Backlog,
	transaction?: Transaction
): Promise<CompilationPrompt> {
	const { userId, compilationGameId } = run;
	if (
		!compilationGameId ||
		run.status !== "completed" ||
		run.isCompilationSummary
	)
		return null;

	const compilation = await gamesService.findActiveCompilationWithParts(
		compilationGameId,
		transaction
	);
	if (!compilation) return null;

	const { game: compilationGame, parts } = compilation;
	const runs = await findPartRuns(
		userId,
		compilationGameId,
		parts.map(part => part.game.id),
		transaction
	);
	const decision = decideCompilationPrompt({
		finishedGameId: run.gameId,
		parts: parts.map(({ game, position }) => ({
			gameId: game.id,
			position,
			runs: runs.filter(partRun => partRun.gameId === game.id)
		})),
		hasCompilationRun: await hasRunOfGame(
			userId,
			compilationGameId,
			transaction
		)
	});
	if (!decision) return null;

	const gameById = new Map(parts.map(({ game }) => [game.id, game]));
	const base = { compilation: compilationGame, platform: run.Platform };
	if (decision.type === "next")
		return {
			...base,
			type: "next",
			game: gameById.get(decision.gameId)!
		};

	return {
		...base,
		type: "finish",
		...calculateCompilationTotals(decision.parts.map(part => part.run)),
		parts: decision.parts.map(part => ({
			game: gameById.get(part.gameId)!,
			run: part.run
		}))
	};
}

export async function findCompilationPrompt(backlogId: string, userId: string) {
	return resolvePrompt(await findOwnedRun(backlogId, userId));
}

export async function createCompilationSummary(
	backlogId: string,
	userId: string
) {
	try {
		return await sequelize.transaction(async transaction => {
			await queueService.lockUserQueue(userId, transaction);

			const run = await findOwnedRun(backlogId, userId, transaction);
			const prompt = await resolvePrompt(run, transaction);
			if (prompt?.type !== "finish")
				throw backlogServiceError.compilationSummaryNotAvailableError();

			const summary = await Backlog.create(
				{
					userId,
					gameId: prompt.compilation.id,
					platformId: run.platformId,
					status: "completed",
					startedAt: prompt.startedAt,
					finishedAt: prompt.finishedAt,
					isPublic: prompt.isPublic,
					isCompilationSummary: true
				},
				{ transaction }
			);
			return (await backlogService.findBacklogById(
				summary.id,
				transaction
			))!;
		});
	} catch (error) {
		rethrowSequelizeError(error, {
			unique: backlogServiceError.compilationSummaryNotAvailableError,
			validation: backlogServiceError.validationError
		});
	}
}
