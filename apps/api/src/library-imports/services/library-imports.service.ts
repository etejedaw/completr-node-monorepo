import { Op, type Order, QueryTypes, type Transaction } from "sequelize";

import * as backlogService from "../../backlog/backlog.service";
import { libraryImportRetryLimiter } from "../../common/config/rate-limiter.config";
import { CHRONOLOGICAL_ORDER } from "../../common/constants/chronological-order.constants";
import { rethrowSequelizeError } from "../../common/errors/sequelize-error.mapper";
import { type RequestUser } from "../../common/interfaces/request-user.interface";
import { isRateLimitingActive } from "../../common/middlewares/rate-limiter.middleware";
import { sequelize } from "../../database/sequelize.database";
import * as gameShelfService from "../../game-shelf/game-shelf.service";
import { GAME_REFERENCE_ATTRS } from "../../games/games.constants";
import * as gamesService from "../../games/games.service";
import * as libraryImportsServiceError from "../errors/library-imports.service-error";
import { LibraryImport } from "../library-import.model";
import { LibraryImportRow } from "../library-import-row.model";
import {
	ACTIVE_IMPORT_STATUSES,
	DEFAULT_IMPORTS_PAGE_SIZE,
	DEFAULT_ROWS_PAGE_SIZE,
	IMPORT_GAME_ATTRS,
	type LibraryImportRowResult,
	MAX_ROW_CANDIDATES,
	MAX_SUGGESTIONS,
	REQUEUED_ROW_RESULTS,
	RESOLVABLE_ROW_RESULTS,
	ROW_INSERT_BATCH_SIZE
} from "../library-imports.constants";
import {
	type CreateLibraryImportInput,
	type LibraryImportDestination,
	type LibraryImportOverview,
	type QuotaReservation,
	type RankedLibraryGame,
	type ResolvedLibraryImportRow,
	type UndoneLibraryImport
} from "../library-imports.interface";
import { type LibraryImportRowsQuery } from "../schemas/library-import-rows-query.schema";
import { type LibraryImportsQuery } from "../schemas/library-imports-query.schema";
import { toRowResultCounts } from "../utils/to-row-result-counts.util";
import { importDestinationOf } from "./library-import-destinations.service";
import { refundQuota, reserveQuota } from "./library-import-quota.service";
import { findSteamPlatform } from "./steam-platform.service";

const NEWEST_QUEUED_ORDER: Order = [
	["queuedAt", "DESC"],
	["id", "DESC"]
];

function rowGameInclude() {
	return gamesService.gameInclude({
		attributes: IMPORT_GAME_ATTRS,
		required: false
	});
}

async function toOverviews(
	libraryImports: LibraryImport[],
	transaction?: Transaction
): Promise<LibraryImportOverview[]> {
	if (libraryImports.length === 0) return [];
	const groups = await sequelize.query<{
		importId: string;
		result: LibraryImportRowResult;
		total: number;
	}>(
		`SELECT "importId", result, COUNT(*)::int AS total FROM "LibraryImportRows" WHERE "importId" IN (:importIds) GROUP BY "importId", result`,
		{
			replacements: { importIds: libraryImports.map(({ id }) => id) },
			type: QueryTypes.SELECT,
			transaction
		}
	);
	return libraryImports.map(libraryImport => ({
		libraryImport,
		counts: toRowResultCounts(
			groups.filter(({ importId }) => importId === libraryImport.id)
		)
	}));
}

async function toOverview(
	libraryImport: LibraryImport,
	transaction?: Transaction
): Promise<LibraryImportOverview> {
	const [overview] = await toOverviews([libraryImport], transaction);
	return overview!;
}

async function requireOwnImport(
	userId: string,
	importId: string,
	transaction?: Transaction
) {
	const libraryImport = await LibraryImport.findOne({
		where: { id: importId, userId },
		transaction
	});
	if (!libraryImport) throw libraryImportsServiceError.notFoundError();
	return libraryImport;
}

async function requireFinishedImport(
	userId: string,
	importId: string,
	transaction: Transaction
) {
	const libraryImport = await requireOwnImport(userId, importId, transaction);
	if (ACTIVE_IMPORT_STATUSES.includes(libraryImport.status))
		throw libraryImportsServiceError.notFinishedError();
	if (libraryImport.status === "undone")
		throw libraryImportsServiceError.alreadyUndoneError();
	return libraryImport;
}

async function withLockedImport<Result>(
	userId: string,
	importId: string,
	work: (
		transaction: Transaction,
		libraryImport: LibraryImport,
		destination: LibraryImportDestination
	) => Promise<Result>
): Promise<Result> {
	const { type } = await requireOwnImport(userId, importId);
	const destination = importDestinationOf(type);
	return destination.withLock(userId, async transaction =>
		work(
			transaction,
			await requireFinishedImport(userId, importId, transaction),
			destination
		)
	);
}

async function requireOwnRow(
	importId: string,
	rowId: string,
	transaction?: Transaction
) {
	const row = await LibraryImportRow.findOne({
		where: { id: rowId, importId },
		transaction
	});
	if (!row) throw libraryImportsServiceError.rowNotFoundError();
	return row;
}

export async function createLibraryImport({
	user,
	type,
	rows,
	isPublic
}: CreateLibraryImportInput): Promise<LibraryImportOverview> {
	try {
		return await sequelize.transaction(async transaction => {
			const libraryImport = await LibraryImport.create(
				{ userId: user.id, type, isPublic, totalRows: rows.length },
				{ transaction }
			);
			const records = rows.map((row, index) => ({
				...row,
				importId: libraryImport.id,
				position: index + 1
			}));
			for (
				let start = 0;
				start < records.length;
				start += ROW_INSERT_BATCH_SIZE
			)
				await LibraryImportRow.bulkCreate(
					records.slice(start, start + ROW_INSERT_BATCH_SIZE),
					{ transaction }
				);
			return toOverview(libraryImport, transaction);
		});
	} catch (error) {
		rethrowSequelizeError(error, {
			unique: libraryImportsServiceError.alreadyActiveError
		});
	}
}

export async function findLibraryImports(
	userId: string,
	{ limit, offset }: LibraryImportsQuery
) {
	const { rows, count } = await LibraryImport.findAndCountAll({
		where: { userId },
		order: NEWEST_QUEUED_ORDER,
		limit: limit ?? DEFAULT_IMPORTS_PAGE_SIZE,
		offset: offset ?? 0
	});
	return { overviews: await toOverviews(rows), total: count };
}

export async function findLibraryImport(
	userId: string,
	importId: string
): Promise<LibraryImportOverview> {
	return toOverview(await requireOwnImport(userId, importId));
}

export async function findLatestLibraryImport(
	userId: string
): Promise<LibraryImportOverview | null> {
	const libraryImport = await LibraryImport.findOne({
		where: { userId },
		order: NEWEST_QUEUED_ORDER
	});
	return libraryImport ? toOverview(libraryImport) : null;
}

export async function findLibraryImportRows(
	userId: string,
	importId: string,
	{ result, limit, offset }: LibraryImportRowsQuery
) {
	await requireOwnImport(userId, importId);
	const { rows, count } = await LibraryImportRow.findAndCountAll({
		where: { importId, ...(result && { result }) },
		include: [rowGameInclude()],
		order: [
			["position", "ASC"],
			["id", "ASC"]
		],
		limit: limit ?? DEFAULT_ROWS_PAGE_SIZE,
		offset: offset ?? 0
	});
	return { rows, total: count };
}

export async function findLibraryImportRowsForExport(
	userId: string,
	importId: string
) {
	await requireOwnImport(userId, importId);
	return LibraryImportRow.findAll({
		where: { importId },
		include: [rowGameInclude()],
		order: [
			["position", "ASC"],
			["id", "ASC"]
		]
	});
}

async function requeueImport(
	libraryImport: LibraryImport,
	transaction: Transaction
) {
	await LibraryImportRow.update(
		{
			result: "pending",
			reason: null,
			candidateGameIds: [],
			gameId: null
		},
		{
			where: {
				importId: libraryImport.id,
				result: REQUEUED_ROW_RESULTS
			},
			transaction
		}
	);
	await libraryImport.update(
		{ status: "queued", queuedAt: new Date(), completedAt: null },
		{ transaction }
	);
}

async function hasWorkToRetry(
	{ id, status }: LibraryImport,
	transaction: Transaction
) {
	if (status === "failed") return true;
	const retryableCount = await LibraryImportRow.count({
		where: { importId: id, result: REQUEUED_ROW_RESULTS },
		transaction
	});
	return retryableCount > 0;
}

export async function retryLibraryImport(
	user: RequestUser,
	importId: string,
	isLimitingActive = isRateLimitingActive()
): Promise<LibraryImportOverview> {
	let reservation: QuotaReservation | null = null;
	try {
		return await withLockedImport(
			user.id,
			importId,
			async (transaction, libraryImport) => {
				if (await hasWorkToRetry(libraryImport, transaction)) {
					reservation = await reserveQuota(
						libraryImportRetryLimiter,
						user,
						libraryImportsServiceError.retryLimitError,
						isLimitingActive
					);
					await requeueImport(libraryImport, transaction);
				}
				return toOverview(libraryImport, transaction);
			}
		);
	} catch (error) {
		await refundQuota(libraryImportRetryLimiter, reservation);
		rethrowSequelizeError(error, {
			unique: libraryImportsServiceError.alreadyActiveError
		});
	}
}

async function findGamesInOrder(gameIds: string[]) {
	const games = await gamesService.findGamesByIds(gameIds);
	const gameById = new Map(games.map(game => [game.id, game]));
	return gameIds.flatMap(id => {
		const game = gameById.get(id);
		return game?.isActive ? [game] : [];
	});
}

export async function findRowCandidates(
	userId: string,
	importId: string,
	rowId: string
) {
	await requireOwnImport(userId, importId);
	const row = await requireOwnRow(importId, rowId);
	if (!RESOLVABLE_ROW_RESULTS.includes(row.result)) return [];

	const candidates = await findGamesInOrder(row.candidateGameIds);
	const games =
		candidates.length > 0
			? candidates
			: await gamesService.searchGamesLocal(row.title);
	return games.slice(0, MAX_ROW_CANDIDATES);
}

export async function resolveLibraryImportRow(
	user: RequestUser,
	importId: string,
	rowId: string,
	gameId: string
): Promise<ResolvedLibraryImportRow> {
	const { type } = await requireOwnImport(user.id, importId);
	const [platform, limit] = await Promise.all([
		findSteamPlatform(),
		importDestinationOf(type).resolveLimit(user)
	]);

	return withLockedImport(
		user.id,
		importId,
		async (transaction, libraryImport, destination) => {
			const row = await requireOwnRow(importId, rowId, transaction);
			if (!RESOLVABLE_ROW_RESULTS.includes(row.result))
				throw libraryImportsServiceError.rowAlreadyResolvedError();

			const outcomes = await destination.addGames(
				{
					userId: user.id,
					platformId: platform.id,
					isPublic: libraryImport.isPublic,
					limit,
					games: [{ rowId: row.id, gameId, addedAt: new Date() }]
				},
				transaction
			);
			const outcome = outcomes.get(row.id);
			if (!outcome || outcome.status === "limit_reached")
				throw destination.limitReachedError();

			await row.update(
				{
					result: outcome.status,
					reason: null,
					candidateGameIds: [],
					gameId,
					gameShelfId: outcome.gameShelfId
				},
				{ transaction }
			);
			await row.reload({ include: [rowGameInclude()], transaction });
			return { row, ...(await toOverview(libraryImport, transaction)) };
		}
	);
}

function findAddedRows(importId: string, transaction: Transaction) {
	return LibraryImportRow.findAll({
		where: { importId, result: "added" },
		attributes: ["id", "gameShelfId"],
		transaction
	});
}

export async function undoLibraryImport(
	userId: string,
	importId: string
): Promise<UndoneLibraryImport> {
	return withLockedImport(
		userId,
		importId,
		async (transaction, libraryImport, destination) => {
			const { removed, kept } = await destination.removeAddedGames(
				userId,
				await findAddedRows(importId, transaction),
				transaction
			);
			await LibraryImportRow.update(
				{ result: "undone" },
				{
					where: { importId, result: "added", gameShelfId: null },
					transaction
				}
			);
			await libraryImport.update({ status: "undone" }, { transaction });
			return {
				removed,
				kept,
				...(await toOverview(libraryImport, transaction))
			};
		}
	);
}

export async function findLibraryImportSuggestions(
	userId: string,
	importId: string
): Promise<RankedLibraryGame[]> {
	const { type } = await requireOwnImport(userId, importId);
	if (type !== "library") return [];
	const addedRows = await LibraryImportRow.findAll({
		where: { importId, result: "added", gameId: { [Op.ne]: null } },
		attributes: ["gameId", "gameShelfId"]
	});
	const gameIds = addedRows.flatMap(({ gameId }) => gameId ?? []);
	const playedGameIds = await backlogService.findGameIdsInBacklogByUser(
		userId,
		gameIds
	);
	return gameShelfService.findBestRatioShelfGames(
		userId,
		addedRows.flatMap(({ gameShelfId }) => gameShelfId ?? []),
		playedGameIds,
		MAX_SUGGESTIONS
	);
}

export async function findLibraryImportsForDataExport(userId: string) {
	return LibraryImport.findAll({
		where: { userId },
		include: [
			{
				model: LibraryImportRow,
				separate: true,
				include: [
					gamesService.gameInclude({
						attributes: GAME_REFERENCE_ATTRS,
						required: false
					})
				],
				order: [
					["position", "ASC"],
					["id", "ASC"]
				]
			}
		],
		order: CHRONOLOGICAL_ORDER
	});
}
