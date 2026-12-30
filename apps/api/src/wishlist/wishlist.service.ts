import { randomUUID } from "node:crypto";

import { Op, type Transaction } from "sequelize";

import { rethrowSequelizeError } from "../common/errors/sequelize-error.mapper";
import { type RequestUser } from "../common/interfaces/request-user.interface";
import { acquireAdvisoryLock } from "../common/utils/acquire-advisory-lock.util";
import { compactPositions as compactPositionsOf } from "../common/utils/compact-positions.util";
import { buildPlatformFilterWhere } from "../common/utils/platform-filter-where.util";
import { buildTextSearchWhere } from "../common/utils/text-search.util";
import { sequelize } from "../database/sequelize.database";
import { GAME_REFERENCE_ATTRS } from "../games/games.constants";
import * as gamesService from "../games/games.service";
import * as moodTagsService from "../mood-tags/mood-tags.service";
import * as platformsService from "../platforms/platforms.service";
import { resolvePremiumAccess } from "../premium-access/services/premium-access.service";
import * as wishlistServiceError from "./errors/wishlist.service-error";
import { type WishlistExportQuery } from "./schemas/wishlist-export-query.schema";
import { type WishlistQuery } from "./schemas/wishlist-query.schema";
import { FREE_WISHLIST_LIMIT, WISHLIST_ORDER } from "./wishlist.constants";
import {
	type ImportWishlistEntriesInput,
	type WishlistUsage
} from "./wishlist.interface";
import { Wishlist } from "./wishlist.model";
import { type WishlistImportStatus } from "./wishlist.types";

function wishlistInclude() {
	return [gamesService.gameInclude(), platformsService.platformInclude()];
}

async function lockUserWishlist(userId: string, transaction: Transaction) {
	await acquireAdvisoryLock(`wishlist:${userId}`, transaction);
}

async function compactPositions(userId: string, transaction: Transaction) {
	await compactPositionsOf({
		table: "Wishlists",
		ownerColumn: "userId",
		ownerIds: [userId],
		transaction
	});
}

export async function replaceWishlist(user: RequestUser, gameIds: string[]) {
	if (gameIds.length > 0) {
		const premiumAccess = await resolvePremiumAccess(
			user,
			"wishlist.unlimited"
		);
		if (!premiumAccess.allowed && gameIds.length > FREE_WISHLIST_LIMIT)
			throw wishlistServiceError.limitReachedError();

		const games = await gamesService.findGamesByIds(gameIds);
		if (games.length !== gameIds.length) {
			const foundIds = new Set(games.map(g => g.id));
			const missing = gameIds.filter(id => !foundIds.has(id));
			throw wishlistServiceError.gamesNotFoundError(missing);
		}
	}

	await sequelize.transaction(async transaction => {
		await lockUserWishlist(user.id, transaction);
		const current = await Wishlist.findAll({
			where: { userId: user.id },
			attributes: ["id", "gameId", "platformId", "createdAt"],
			transaction
		});
		const currentByGameId = new Map(
			current.map(entry => [entry.gameId, entry])
		);
		const now = new Date();

		await Wishlist.destroy({ where: { userId: user.id }, transaction });
		await Wishlist.bulkCreate(
			gameIds.map((gameId, index) => {
				const kept = currentByGameId.get(gameId);
				return {
					id: kept?.id ?? randomUUID(),
					userId: user.id,
					gameId,
					platformId: kept?.platformId ?? null,
					position: index + 1,
					createdAt: kept?.createdAt ?? now
				};
			}),
			{ transaction }
		);
	});

	if (gameIds.length === 0) return [];
	return Wishlist.findAll({
		where: { userId: user.id },
		include: wishlistInclude(),
		order: WISHLIST_ORDER
	});
}

export async function withLockedWishlist<Result>(
	userId: string,
	work: (transaction: Transaction) => Promise<Result>
): Promise<Result> {
	return sequelize.transaction(async transaction => {
		await lockUserWishlist(userId, transaction);
		return work(transaction);
	});
}

export async function resolveWishlistLimit(
	user: Pick<RequestUser, "id" | "role">
): Promise<number | null> {
	const { allowed } = await resolvePremiumAccess(user, "wishlist.unlimited");
	return allowed ? null : FREE_WISHLIST_LIMIT;
}

export async function countWishlistEntries(
	userId: string,
	transaction?: Transaction
) {
	return Wishlist.count({ where: { userId }, transaction });
}

export async function findWishlistUsage(
	user: Pick<RequestUser, "id" | "role">
): Promise<WishlistUsage> {
	const [used, limit] = await Promise.all([
		countWishlistEntries(user.id),
		resolveWishlistLimit(user)
	]);
	return { used, limit };
}

async function findLastPosition(userId: string, transaction: Transaction) {
	const lastPosition = await Wishlist.max<number | null, Wishlist>(
		"position",
		{ where: { userId }, transaction }
	);
	return lastPosition ?? 0;
}

export async function importWishlistEntries(
	{ userId, platformId, limit, entries }: ImportWishlistEntriesInput,
	transaction: Transaction
): Promise<Map<string, WishlistImportStatus>> {
	if (entries.length === 0) return new Map();

	const wantedEntries = await Wishlist.findAll({
		where: { userId, gameId: entries.map(({ gameId }) => gameId) },
		attributes: ["gameId"],
		transaction
	});
	const wantedGameIds = new Set(wantedEntries.map(({ gameId }) => gameId));
	const lastPosition = await findLastPosition(userId, transaction);
	const freeSlots =
		limit === null
			? Number.POSITIVE_INFINITY
			: limit - (await countWishlistEntries(userId, transaction));

	const statuses = new Map<string, WishlistImportStatus>();
	const newEntries: Record<string, unknown>[] = [];
	for (const { id, gameId } of entries) {
		if (wantedGameIds.has(gameId)) {
			statuses.set(id, "already_owned");
			continue;
		}
		if (newEntries.length >= freeSlots) {
			statuses.set(id, "limit_reached");
			continue;
		}
		newEntries.push({
			id,
			userId,
			gameId,
			platformId,
			position: lastPosition + newEntries.length + 1
		});
		wantedGameIds.add(gameId);
		statuses.set(id, "added");
	}
	await Wishlist.bulkCreate(newEntries, { transaction });
	return statuses;
}

export async function removeWishlistEntries(
	userId: string,
	ids: string[],
	transaction: Transaction
) {
	const removedCount = await Wishlist.destroy({
		where: { id: ids, userId },
		transaction
	});
	if (removedCount > 0) await compactPositions(userId, transaction);
	return removedCount;
}

async function addEntry(
	user: RequestUser,
	gameId: string,
	platformId: string | null,
	unlimited: boolean,
	transaction: Transaction
) {
	await lockUserWishlist(user.id, transaction);

	const existing = await Wishlist.findOne({
		where: { userId: user.id, gameId },
		transaction
	});
	if (existing) throw wishlistServiceError.alreadyExistsError();

	const count = await countWishlistEntries(user.id, transaction);
	if (!unlimited && count >= FREE_WISHLIST_LIMIT)
		throw wishlistServiceError.limitReachedError();

	const lastPosition = await findLastPosition(user.id, transaction);
	await Wishlist.create(
		{
			userId: user.id,
			gameId,
			platformId,
			position: lastPosition + 1
		},
		{ transaction }
	);
	return Wishlist.findOne({
		where: { userId: user.id, gameId },
		include: wishlistInclude(),
		transaction
	});
}

export async function addToWishlist(
	user: RequestUser,
	gameId: string,
	platformId?: string
) {
	const game = await gamesService.findGameRecordById(gameId);
	if (!game) throw wishlistServiceError.gamesNotFoundError([gameId]);

	if (platformId) {
		const platform = await platformsService.findPlatformById(platformId);
		if (!platform) throw wishlistServiceError.platformNotFoundError();
	}

	const premiumAccess = await resolvePremiumAccess(
		user,
		"wishlist.unlimited"
	);

	try {
		return await sequelize.transaction(transaction =>
			addEntry(
				user,
				gameId,
				platformId ?? null,
				premiumAccess.allowed,
				transaction
			)
		);
	} catch (error) {
		rethrowSequelizeError(error, {
			unique: () => wishlistServiceError.alreadyExistsError()
		});
	}
}

export async function removeFromWishlist(user: RequestUser, gameId: string) {
	await sequelize.transaction(async transaction => {
		await lockUserWishlist(user.id, transaction);
		const deleted = await Wishlist.destroy({
			where: { userId: user.id, gameId },
			transaction
		});
		if (deleted === 0) throw wishlistServiceError.notFoundError();
		await compactPositions(user.id, transaction);
	});
}

export async function findWishlistByUserId(userId: string) {
	return Wishlist.findAll({
		where: { userId },
		attributes: ["gameId"]
	});
}

export async function findGameEntriesByUserId(
	userId: string,
	gameIds?: string[]
) {
	const where: Record<string, unknown> = { userId };
	if (gameIds) where.gameId = { [Op.in]: gameIds };

	return Wishlist.findAll({
		where,
		attributes: ["gameId"],
		include: [
			{
				...gamesService.gameInclude(),
				attributes: ["id", "code", "title", "coverUrl", "backgroundUrl"]
			}
		],
		order: WISHLIST_ORDER
	});
}

export async function findWishlistByUserIdPaginated(
	userId: string,
	pagination: WishlistQuery = {}
) {
	const gameInclude: Record<string, unknown> = {
		...gamesService.gameInclude()
	};
	const titleWhere = pagination.search
		? buildTextSearchWhere(pagination.search, ["Game.title"])
		: null;
	if (titleWhere) {
		gameInclude.where = titleWhere;
		gameInclude.required = true;
	}

	const query: Record<string, unknown> = {
		where: {
			userId,
			...(pagination.mood_tags && {
				gameId: moodTagsService.taggedGameIdsFilter(
					userId,
					pagination.mood_tags
				)
			})
		},
		include: [gameInclude, { ...platformsService.platformInclude() }],
		order: WISHLIST_ORDER
	};
	if (pagination.limit) query.limit = pagination.limit;
	if (pagination.offset) query.offset = pagination.offset;

	const { rows, count } = await Wishlist.findAndCountAll(query);
	return { rows, total: count };
}

export async function findWishlistForExport(
	userId: string,
	filters: WishlistExportQuery = {}
) {
	const titleWhere = filters.search
		? buildTextSearchWhere(filters.search, ["Game.title"])
		: null;

	return Wishlist.findAll({
		where: {
			userId,
			...buildPlatformFilterWhere(filters.platform),
			...(filters.mood_tags && {
				gameId: moodTagsService.taggedGameIdsFilter(
					userId,
					filters.mood_tags
				)
			})
		},
		include: [
			{
				...gamesService.gameInclude(),
				attributes: ["id", "title"],
				...(titleWhere && { required: true, where: titleWhere })
			},
			{
				...platformsService.platformInclude(),
				attributes: ["id", "name"]
			}
		],
		order: WISHLIST_ORDER
	});
}

export async function existsByGameId(
	gameId: string,
	transaction?: Transaction
) {
	return (
		(await Wishlist.findOne({
			where: { gameId: gameId },
			attributes: ["id"],
			transaction
		})) !== null
	);
}

export async function findWishlistForDataExport(userId: string) {
	return Wishlist.findAll({
		where: { userId },
		include: [
			{ ...gamesService.gameInclude(), attributes: GAME_REFERENCE_ATTRS },
			{
				...platformsService.platformInclude(),
				attributes: ["id", "name"]
			}
		],
		order: WISHLIST_ORDER
	});
}
