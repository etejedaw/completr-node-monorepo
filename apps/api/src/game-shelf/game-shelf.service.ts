import { randomUUID } from "node:crypto";

import { col, literal, Op, type Transaction } from "sequelize";

import { CHRONOLOGICAL_ORDER } from "../common/constants/chronological-order.constants";
import { rethrowSequelizeError } from "../common/errors/sequelize-error.mapper";
import { type BulkResult } from "../common/interfaces/bulk-result.interface";
import { type RequestUser } from "../common/interfaces/request-user.interface";
import { type PaginationQuery } from "../common/schemas/pagination-query.schema";
import { acquireAdvisoryLock } from "../common/utils/acquire-advisory-lock.util";
import { calculateRatio } from "../common/utils/calculate-ratio.util";
import { buildPlatformFilterWhere } from "../common/utils/platform-filter-where.util";
import { splitByPresence } from "../common/utils/split-by-presence.util";
import { buildTextSearchWhere } from "../common/utils/text-search.util";
import { toBulkSkipped } from "../common/utils/to-bulk-skipped.util";
import { sequelize } from "../database/sequelize.database";
import { Game } from "../games/game.model";
import {
	CANONICAL_DURATION_SUBQUERY,
	CANONICAL_SCORE_SUBQUERY,
	GAME_REFERENCE_ATTRS
} from "../games/games.constants";
import * as moodTagsService from "../mood-tags/mood-tags.service";
import { Platform } from "../platforms/platform.model";
import { resolvePremiumAccess } from "../premium-access/services/premium-access.service";
import { type RegisterGameShelfDto } from "./dtos/register-game-shelf.dto";
import { type UpdateGameShelfDto } from "./dtos/update-game-shelf.dto";
import * as gameShelfServiceError from "./errors/game-shelf.service-error";
import { FREE_SHELF_LIMIT, SHELF_ORDER } from "./game-shelf.constants";
import {
	type ImportShelfCopiesInput,
	type RankedShelfGame,
	type ShelfUsage
} from "./game-shelf.interface";
import { GameShelf } from "./game-shelf.model";
import { type ShelfCopyOutcome } from "./game-shelf.types";
import { type GameShelfExportQuery } from "./schemas/game-shelf-export-query.schema";
import { type GameShelfQuery } from "./schemas/game-shelf-query.schema";

const GAME_ATTRS = [
	"id",
	"code",
	"title",
	"coverUrl",
	"backgroundUrl",
	"isDlc"
];
const PLATFORM_ATTRS = [
	"id",
	"name",
	"code",
	"abbreviation",
	"generation",
	"logoUrl",
	"releaseAt"
];

const shelfInclude = [
	{ model: Game, attributes: GAME_ATTRS },
	{ model: Platform, attributes: PLATFORM_ATTRS }
];

async function lockUserShelf(userId: string, transaction: Transaction) {
	await acquireAdvisoryLock(`game-shelf:${userId}`, transaction);
}

export async function withLockedShelf<Result>(
	userId: string,
	work: (transaction: Transaction) => Promise<Result>
): Promise<Result> {
	return sequelize.transaction(async transaction => {
		await lockUserShelf(userId, transaction);
		return work(transaction);
	});
}

export async function resolveShelfLimit(
	user: Pick<RequestUser, "id" | "role">
): Promise<number | null> {
	const { allowed } = await resolvePremiumAccess(
		user,
		"game-shelf.unlimited"
	);
	return allowed ? null : FREE_SHELF_LIMIT;
}

export async function countShelfEntries(
	userId: string,
	transaction?: Transaction
) {
	return GameShelf.count({ where: { userId }, transaction });
}

export async function findShelfUsage(
	user: Pick<RequestUser, "id" | "role">
): Promise<ShelfUsage> {
	const [used, limit] = await Promise.all([
		countShelfEntries(user.id),
		resolveShelfLimit(user)
	]);
	return { used, limit };
}

export async function importShelfCopies(
	{ userId, platformId, isPublic, limit, copies }: ImportShelfCopiesInput,
	transaction: Transaction
): Promise<Map<string, ShelfCopyOutcome>> {
	if (copies.length === 0) return new Map();

	const ownedEntries = await GameShelf.findAll({
		where: {
			userId,
			platformId,
			gameId: copies.map(({ gameId }) => gameId)
		},
		attributes: ["gameId"],
		transaction
	});
	const ownedGameIds = new Set(ownedEntries.map(({ gameId }) => gameId));
	let freeSlots =
		limit === null
			? Number.POSITIVE_INFINITY
			: limit - (await countShelfEntries(userId, transaction));

	const outcomes = new Map<string, ShelfCopyOutcome>();
	const newEntries: Record<string, unknown>[] = [];
	for (const { key, gameId, addedAt } of copies) {
		if (ownedGameIds.has(gameId)) {
			outcomes.set(key, { status: "already_owned" });
			continue;
		}
		if (freeSlots <= 0) {
			outcomes.set(key, { status: "limit_reached" });
			continue;
		}
		const id = randomUUID();
		newEntries.push({
			id,
			userId,
			gameId,
			platformId,
			isPublic,
			createdAt: addedAt,
			updatedAt: addedAt
		});
		ownedGameIds.add(gameId);
		freeSlots--;
		outcomes.set(key, { status: "added", entryId: id });
	}
	await GameShelf.bulkCreate(newEntries, { transaction });
	return outcomes;
}

export async function removeUneditedShelfEntries(
	userId: string,
	ids: string[],
	transaction: Transaction
) {
	const where = { id: ids, userId };
	const removed = await GameShelf.destroy({
		where: { ...where, updatedAt: { [Op.eq]: col("createdAt") } },
		transaction
	});
	const kept = await GameShelf.count({ where, transaction });
	return { removed, kept };
}

export async function findBestRatioShelfGames(
	userId: string,
	entryIds: string[],
	excludedGameIds: string[],
	limit: number
): Promise<RankedShelfGame[]> {
	const entries = await GameShelf.findAll({
		where: {
			id: entryIds,
			userId,
			gameId: { [Op.notIn]: excludedGameIds },
			[Op.and]: [
				literal(`${CANONICAL_SCORE_SUBQUERY} > 0`),
				literal(`${CANONICAL_DURATION_SUBQUERY} > 0`)
			]
		},
		attributes: [
			"id",
			[literal(`${CANONICAL_SCORE_SUBQUERY}::float8`), "score"],
			[literal(`${CANONICAL_DURATION_SUBQUERY}::float8`), "duration"]
		],
		include: [
			{
				model: Game,
				attributes: [...GAME_ATTRS, "releaseAt"],
				where: { isActive: true }
			}
		],
		order: [
			[
				literal(
					`${CANONICAL_SCORE_SUBQUERY} / ${CANONICAL_DURATION_SUBQUERY}`
				),
				"DESC"
			],
			["id", "DESC"]
		],
		limit
	});
	return entries.map(entry => ({
		game: entry.Game,
		ratio:
			calculateRatio(
				entry.get("score") as number,
				entry.get("duration") as number
			) ?? 0
	}));
}

async function createShelfEntry(
	user: RequestUser,
	registerGameShelfDto: RegisterGameShelfDto,
	unlimited: boolean,
	transaction: Transaction
) {
	await lockUserShelf(user.id, transaction);

	if (!unlimited) {
		const count = await countShelfEntries(user.id, transaction);
		if (count >= FREE_SHELF_LIMIT)
			throw gameShelfServiceError.limitReachedError();
	}

	return GameShelf.create(
		{ ...registerGameShelfDto, userId: user.id },
		{ transaction }
	);
}

export async function registerGameShelf(
	user: RequestUser,
	registerGameShelfDto: RegisterGameShelfDto,
	transaction?: Transaction
) {
	const unlimited = (await resolveShelfLimit(user)) === null;

	try {
		if (transaction)
			return await createShelfEntry(
				user,
				registerGameShelfDto,
				unlimited,
				transaction
			);
		return await sequelize.transaction(shelfTransaction =>
			createShelfEntry(
				user,
				registerGameShelfDto,
				unlimited,
				shelfTransaction
			)
		);
	} catch (error) {
		rethrowSequelizeError(error, {
			unique: gameShelfServiceError.uniqueConstraintError,
			validation: gameShelfServiceError.validationError
		});
	}
}

export async function existsGameShelfEntry(
	userId: string,
	gameId: string,
	platformId: string,
	transaction?: Transaction
) {
	const count = await GameShelf.count({
		where: { userId, gameId, platformId },
		transaction
	});
	return count > 0;
}

async function findGameShelfById(id: string) {
	return await GameShelf.findOne({ where: { id } });
}

export async function findGameEntriesByUserId(
	userId: string,
	publicOnly: boolean,
	gameIds?: string[]
) {
	const where: Record<string, unknown> = { userId };
	if (publicOnly) where.isPublic = true;
	if (gameIds) where.gameId = { [Op.in]: gameIds };

	return GameShelf.findAll({
		where,
		attributes: ["gameId"],
		include: [
			{
				model: Game,
				attributes: ["id", "code", "title", "coverUrl", "backgroundUrl"]
			}
		],
		order: [
			["createdAt", "DESC"],
			["id", "DESC"]
		]
	});
}

function taggedGamesWhere(userId: string, moodTags?: readonly string[]) {
	if (!moodTags) return {};
	return {
		[Op.and]: [
			{ gameId: moodTagsService.taggedGameIdsFilter(userId, moodTags) }
		]
	};
}

export async function findGameShelfByUserIdPaginated(
	userId: string,
	pagination: GameShelfQuery = {}
) {
	const gameInclude: Record<string, unknown> = {
		model: Game,
		attributes: GAME_ATTRS
	};
	const titleWhere = pagination.search
		? buildTextSearchWhere(pagination.search, ["Game.title"])
		: null;
	if (titleWhere) gameInclude.where = titleWhere;

	const query: Record<string, unknown> = {
		where: {
			userId,
			...(pagination.game_id && { gameId: pagination.game_id }),
			...taggedGamesWhere(userId, pagination.mood_tags)
		},
		include: [gameInclude, { model: Platform, attributes: PLATFORM_ATTRS }],
		order: SHELF_ORDER,
		distinct: true
	};
	if (pagination.limit) query.limit = pagination.limit;
	if (pagination.offset) query.offset = pagination.offset;

	const { rows, count } = await GameShelf.findAndCountAll(query);
	return { rows, total: count };
}

export async function findPublicGameShelfByUserId(
	userId: string,
	pagination: PaginationQuery = {}
) {
	const query: Record<string, unknown> = {
		where: { userId, isPublic: true },
		include: shelfInclude,
		order: SHELF_ORDER,
		distinct: true
	};
	if (pagination.limit) query.limit = pagination.limit;
	if (pagination.offset) query.offset = pagination.offset;

	const { rows, count } = await GameShelf.findAndCountAll(query);
	return { rows, total: count };
}

export async function updateGameShelf(
	id: string,
	userId: string,
	updateGameShelfDto: UpdateGameShelfDto
) {
	const gameShelf = await findGameShelfById(id);
	if (!gameShelf || gameShelf.userId !== userId)
		throw gameShelfServiceError.notFoundError();

	await gameShelf.update(updateGameShelfDto);
	return gameShelf;
}

async function destroyOwnedGameShelfEntries(
	userId: string,
	ids: string[],
	transaction?: Transaction
) {
	const owned = await GameShelf.findAll({
		where: { id: ids, userId },
		attributes: ["id"],
		transaction
	});
	const ownedIds = owned.map(entry => entry.id);
	if (ownedIds.length > 0)
		await GameShelf.destroy({
			where: { id: ownedIds, userId },
			transaction
		});
	return ownedIds;
}

export async function removeGameShelf(id: string, userId: string) {
	const removedIds = await destroyOwnedGameShelfEntries(userId, [id]);
	return removedIds.length > 0;
}

export async function bulkDeleteGameShelf(
	userId: string,
	ids: string[]
): Promise<BulkResult> {
	const removedIds = await sequelize.transaction(transaction =>
		destroyOwnedGameShelfEntries(userId, ids, transaction)
	);
	const { present: succeeded, missing } = splitByPresence(ids, removedIds);
	return {
		succeeded,
		skipped: toBulkSkipped(
			missing,
			gameShelfServiceError.notFoundError().code
		)
	};
}

export async function findGameShelfForExport(
	userId: string,
	filters: GameShelfExportQuery = {}
) {
	const titleWhere = filters.search
		? buildTextSearchWhere(filters.search, ["Game.title"])
		: null;

	return GameShelf.findAll({
		where: {
			userId,
			...buildPlatformFilterWhere(filters.platform),
			...taggedGamesWhere(userId, filters.mood_tags)
		},
		include: [
			{
				model: Game,
				attributes: ["id", "title"],
				...(titleWhere && { required: true, where: titleWhere })
			},
			{ model: Platform, attributes: ["id", "name"] }
		],
		order: [
			[Game, "title", "ASC"],
			["createdAt", "ASC"],
			["id", "ASC"]
		]
	});
}

export async function existsByGameId(
	gameId: string,
	transaction?: Transaction
) {
	return (
		(await GameShelf.findOne({
			where: { gameId: gameId },
			attributes: ["id"],
			transaction
		})) !== null
	);
}

export function gameInShelfSql(
	userIdSql: string,
	gameIdSql: string,
	publicOnly: boolean
) {
	const onlyPublic = publicOnly ? ` AND "owned"."isPublic" = true` : "";
	return `EXISTS (SELECT 1 FROM "GameShelves" AS "owned" WHERE "owned"."userId" = ${userIdSql} AND "owned"."gameId" = ${gameIdSql}${onlyPublic})`;
}

export async function findGameShelfForDataExport(userId: string) {
	return GameShelf.findAll({
		where: { userId },
		include: [
			{ model: Game, attributes: GAME_REFERENCE_ATTRS },
			{ model: Platform, attributes: ["id", "name"] }
		],
		order: CHRONOLOGICAL_ORDER
	});
}
