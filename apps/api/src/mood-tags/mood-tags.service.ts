import {
	literal,
	Op,
	QueryTypes,
	type Transaction,
	type WhereOperators
} from "sequelize";

import {
	deleteTagActivities,
	renameTagActivities
} from "../activity/services/tag-activities.service";
import * as backlogService from "../backlog/backlog.service";
import { CHRONOLOGICAL_ORDER } from "../common/constants/chronological-order.constants";
import { type RequestUser } from "../common/interfaces/request-user.interface";
import { acquireAdvisoryLock } from "../common/utils/acquire-advisory-lock.util";
import { buildTextSearchSqlCondition } from "../common/utils/text-search.util";
import { toBulkSkipped } from "../common/utils/to-bulk-skipped.util";
import { sequelize } from "../database/sequelize.database";
import * as gameShelfService from "../game-shelf/game-shelf.service";
import * as gamesService from "../games/games.service";
import { resolvePremiumAccess } from "../premium-access/services/premium-access.service";
import * as moodTagsServiceError from "./errors/mood-tags.service-error";
import { MoodTagMeta } from "./mood-tag-meta.model";
import {
	COMMUNITY_TAG_MIN_PLAYERS,
	FREE_TAG_LIMIT,
	GAME_COMMUNITY_TAGS_LIMIT,
	MAX_FAVORITE_TAGS,
	MAX_NEW_TAG_LENGTH,
	MAX_TAG_DESCRIPTION_LENGTH,
	MAX_TAG_LENGTH,
	MAX_TAGS_PER_GAME
} from "./mood-tags.constants";
import {
	type AddedTagGames,
	type CommunityTagStats,
	type CommunityTagStatsRow,
	type GameCommunityTag,
	type GameCommunityTagRow,
	type OwnTaggedGamesPage,
	type PublicTaggedGameRow,
	type ReplacedGameTags,
	type TagDetails,
	type TaggedGameIdRow,
	type TaggedGamesPage,
	type TagIdentity,
	type TotalRow,
	type UserTagRow
} from "./mood-tags.interface";
import { type TagGamesQuery } from "./schemas/tag-games-query.schema";
import { UserGameTag } from "./user-game-tag.model";
import { isReadableTag } from "./utils/is-readable-tag.util";
import { normalizeTag, normalizeTags } from "./utils/normalize-tag.util";
import { ownTagVersionByCode } from "./utils/own-tag-versions.util";
import { toTagCode } from "./utils/to-tag-code.util";

const COMMUNITY_VOTES_FROM = `"UserGameTags" AS "vote"
	JOIN "Users" AS "voter" ON "voter"."id" = "vote"."userId" AND "voter"."isActive" = true`;
const ACTIVE_VOTED_GAME_JOIN = `JOIN "Games" AS "votedGame" ON "votedGame"."id" = "vote"."gameId" AND "votedGame"."isActive" = true`;

async function lockUserTags(userId: string, transaction: Transaction) {
	await acquireAdvisoryLock(`mood-tags:${userId}`, transaction);
}

function normalizeValidTag(rawTag: string) {
	const tag = normalizeTag(rawTag);
	if (!tag) throw moodTagsServiceError.invalidTagError("empty");
	if (tag.length > MAX_TAG_LENGTH)
		throw moodTagsServiceError.invalidTagError("too long");
	return tag;
}

function normalizeDescription(description: string | null | undefined) {
	if (description === null || description === undefined) return null;
	return description.trim().slice(0, MAX_TAG_DESCRIPTION_LENGTH) || null;
}

function definedTagDetails(details: TagDetails) {
	return {
		...(details.description !== undefined && {
			description: normalizeDescription(details.description)
		}),
		...(details.icon !== undefined && { icon: details.icon }),
		...(details.color !== undefined && { color: details.color })
	};
}

async function findTagNamesByUser(userId: string, transaction?: Transaction) {
	const rows = (await sequelize.query(
		`SELECT "tag" FROM "UserGameTags" WHERE "userId" = :userId
		UNION
		SELECT "tag" FROM "MoodTagMetas" WHERE "userId" = :userId`,
		{ replacements: { userId }, type: QueryTypes.SELECT, transaction }
	)) as { tag: string }[];
	return new Set(rows.map(row => row.tag));
}

async function assertWithinTagLimit(
	userId: string,
	tags: readonly string[],
	unlimited: boolean,
	transaction: Transaction
) {
	if (unlimited) return;
	const existing = await findTagNamesByUser(userId, transaction);
	const newTags = tags.filter(tag => !existing.has(tag));
	if (newTags.length > 0 && existing.size + newTags.length > FREE_TAG_LIMIT)
		throw moodTagsServiceError.limitReachedError(FREE_TAG_LIMIT);
}

async function assertNewTagsAreValid(
	userId: string,
	tags: readonly string[],
	transaction: Transaction
) {
	const suspects = tags.filter(
		tag => tag.length > MAX_NEW_TAG_LENGTH || !isReadableTag(tag)
	);
	if (suspects.length === 0) return;
	const existing = await findTagNamesByUser(userId, transaction);
	const rejected = suspects.filter(tag => !existing.has(tag));
	if (rejected.some(tag => tag.length > MAX_NEW_TAG_LENGTH))
		throw moodTagsServiceError.invalidTagError("too long");
	if (rejected.length > 0)
		throw moodTagsServiceError.unreadableTagError(rejected);
}

async function writeGameTags(
	userId: string,
	gameId: string,
	tags: string[],
	transaction: Transaction
): Promise<ReplacedGameTags> {
	const current = await UserGameTag.findAll({
		where: { userId, gameId },
		attributes: ["tag", "code"],
		transaction
	});
	const currentTags = new Set(current.map(row => row.tag));
	const removed = current
		.filter(row => !tags.includes(row.tag))
		.map(({ tag, code }) => ({ tag, code }));
	const added = tags
		.filter(tag => !currentTags.has(tag))
		.map(tag => ({ tag, code: toTagCode(tag) }));

	if (removed.length > 0)
		await UserGameTag.destroy({
			where: { userId, gameId, tag: removed.map(({ tag }) => tag) },
			transaction
		});
	if (added.length > 0)
		await UserGameTag.bulkCreate(
			added.map(identity => ({ userId, gameId, ...identity })),
			{ transaction }
		);
	return { tags, added, removed };
}

export async function replaceTags(
	user: RequestUser,
	gameId: string,
	rawTags: readonly string[],
	transaction?: Transaction
) {
	const userId = user.id;
	const game = await gamesService.findGameById(gameId);
	if (!game) throw moodTagsServiceError.gameNotFoundError();

	const tags = normalizeTags(rawTags);
	if (tags.length > MAX_TAGS_PER_GAME)
		throw moodTagsServiceError.tooManyTagsError(MAX_TAGS_PER_GAME);

	const unlimited = await resolveUnlimitedTags(user);
	const replaceUnderLock = async (activeTransaction: Transaction) => {
		await lockUserTags(userId, activeTransaction);
		await assertNewTagsAreValid(userId, tags, activeTransaction);
		await assertWithinTagLimit(userId, tags, unlimited, activeTransaction);
		return writeGameTags(userId, gameId, tags, activeTransaction);
	};
	if (transaction) return replaceUnderLock(transaction);
	return sequelize.transaction(replaceUnderLock);
}

async function findLibraryGameIds(userId: string, gameIds: string[]) {
	const [backlogGameIds, shelfEntries] = await Promise.all([
		backlogService.findGameIdsInBacklogByUser(userId, gameIds),
		gameShelfService.findGameEntriesByUserId(userId, false, gameIds)
	]);
	return new Set([
		...backlogGameIds,
		...shelfEntries.map(entry => entry.gameId)
	]);
}

export async function addGamesToTag(
	userId: string,
	rawTag: string,
	gameIds: string[]
): Promise<AddedTagGames> {
	const tag = normalizeValidTag(rawTag);
	const code = toTagCode(tag);
	const libraryGameIds = await findLibraryGameIds(userId, gameIds);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const owned = await findTagNamesByUser(userId, transaction);
		if (!owned.has(tag)) throw moodTagsServiceError.tagNotFoundError();

		const rows = await UserGameTag.findAll({
			where: { userId, gameId: gameIds },
			attributes: ["gameId", "code"],
			transaction
		});
		const codesByGame = Map.groupBy(rows, row => row.gameId);
		const hasTag = (gameId: string) =>
			codesByGame.get(gameId)?.some(row => row.code === code) ?? false;
		const isFull = (gameId: string) =>
			(codesByGame.get(gameId)?.length ?? 0) >= MAX_TAGS_PER_GAME;

		const outsideLibrary = gameIds.filter(id => !libraryGameIds.has(id));
		const inLibrary = gameIds.filter(id => libraryGameIds.has(id));
		const alreadyTagged = inLibrary.filter(hasTag);
		const untagged = inLibrary.filter(id => !hasTag(id));
		const added = untagged.filter(id => !isFull(id));

		if (added.length > 0)
			await UserGameTag.bulkCreate(
				added.map(gameId => ({ userId, gameId, tag, code })),
				{ transaction }
			);

		return {
			tag,
			code,
			usageCount: await UserGameTag.count({
				where: { userId, tag },
				transaction
			}),
			added,
			alreadyTagged,
			skipped: [
				...toBulkSkipped(untagged.filter(isFull), "MOOD_TAGS_TOO_MANY"),
				...toBulkSkipped(
					outsideLibrary,
					"MOOD_TAGS_GAME_NOT_IN_LIBRARY"
				)
			]
		};
	});
}

export async function findTagsByGame(userId: string, gameId: string) {
	const rows = await UserGameTag.findAll({
		where: { userId, gameId },
		attributes: ["tag"],
		order: [
			["tag", "ASC"],
			["id", "ASC"]
		]
	});
	return rows.map(r => r.tag);
}

export async function findTagsByUser(userId: string) {
	return sequelize.query<UserTagRow>(
		`WITH ugt AS (
			SELECT "tag", COUNT(*)::int AS "usageCount"
			FROM "UserGameTags"
			WHERE "userId" = :userId
			GROUP BY "tag"
		),
		mtm AS (
			SELECT "tag", "description", "favoriteOrder", "icon", "color"
			FROM "MoodTagMetas"
			WHERE "userId" = :userId
		)
		SELECT
			COALESCE(ugt."tag", mtm."tag") AS "tag",
			COALESCE(ugt."usageCount", 0) AS "usageCount",
			mtm."description" AS "description",
			mtm."favoriteOrder" AS "favoriteOrder",
			mtm."icon" AS "icon",
			mtm."color" AS "color"
		FROM ugt
		FULL OUTER JOIN mtm ON mtm."tag" = ugt."tag"
		ORDER BY "usageCount" DESC, "tag" ASC`,
		{
			replacements: { userId },
			type: QueryTypes.SELECT
		}
	);
}

export async function findGamesByOwnTag(
	userId: string,
	rawTag: string,
	page: TagGamesQuery
): Promise<OwnTaggedGamesPage> {
	const tag = normalizeValidTag(rawTag);
	const owned = await findTagNamesByUser(userId);
	if (!owned.has(tag)) throw moodTagsServiceError.tagNotFoundError();

	const [total, rows] = await Promise.all([
		UserGameTag.count({ where: { userId, tag } }),
		sequelize.query<TaggedGameIdRow>(
			`SELECT "vote"."gameId"
			FROM "UserGameTags" AS "vote"
			JOIN "Games" AS "game" ON "game"."id" = "vote"."gameId"
			WHERE "vote"."userId" = :userId AND "vote"."tag" = :tag
			ORDER BY "game"."title" ASC, "game"."id" ASC
			LIMIT :limit OFFSET :offset`,
			{
				replacements: {
					userId,
					tag,
					limit: page.limit,
					offset: page.offset
				},
				type: QueryTypes.SELECT
			}
		)
	]);

	const games = await gamesService.findGamesWithRatioByIds(
		rows.map(row => row.gameId)
	);
	const gameById = new Map(games.map(game => [game.id, game]));
	return {
		tag,
		code: toTagCode(tag),
		total,
		games: rows.flatMap(row => gameById.get(row.gameId) ?? [])
	};
}

async function resolveUnlimitedTags(user: RequestUser) {
	const { allowed } = await resolvePremiumAccess(user, "mood-tags.unlimited");
	return allowed;
}

export async function createTag(
	user: RequestUser,
	rawTag: string,
	details: TagDetails
) {
	const userId = user.id;
	const tag = normalizeValidTag(rawTag);
	const newTagDetails = {
		description: normalizeDescription(details.description),
		icon: details.icon ?? null,
		color: details.color ?? null
	};
	const unlimited = await resolveUnlimitedTags(user);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const existing = await MoodTagMeta.findOne({
			where: { userId, tag },
			transaction
		});
		if (existing)
			return {
				tag,
				description: existing.description,
				icon: existing.icon,
				color: existing.color,
				created: false
			};

		await assertNewTagsAreValid(userId, [tag], transaction);
		await assertWithinTagLimit(userId, [tag], unlimited, transaction);

		await MoodTagMeta.create(
			{ userId, tag, ...newTagDetails },
			{ transaction }
		);
		return { tag, ...newTagDetails, created: true };
	});
}

export async function updateTagDetails(
	user: RequestUser,
	rawTag: string,
	details: TagDetails
) {
	const userId = user.id;
	const tag = normalizeValidTag(rawTag);
	const changedDetails = definedTagDetails(details);
	const unlimited = await resolveUnlimitedTags(user);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		await assertNewTagsAreValid(userId, [tag], transaction);
		await assertWithinTagLimit(userId, [tag], unlimited, transaction);

		const [meta] = await MoodTagMeta.upsert(
			{ userId, tag, ...changedDetails },
			{ transaction }
		);
		return meta;
	});
}

export async function renameTag(
	userId: string,
	rawOldTag: string,
	rawNewTag: string
) {
	const oldTag = normalizeTag(rawOldTag);
	const newTag = normalizeTag(rawNewTag);
	if (!oldTag || !newTag) throw moodTagsServiceError.invalidTagError("empty");
	if (oldTag === newTag) return;
	if (newTag.length > MAX_NEW_TAG_LENGTH)
		throw moodTagsServiceError.invalidTagError("too long");
	if (!isReadableTag(newTag))
		throw moodTagsServiceError.unreadableTagError([newTag]);
	const newCode = toTagCode(newTag);

	const exists =
		(await UserGameTag.count({ where: { userId, tag: oldTag } })) > 0 ||
		(await MoodTagMeta.count({ where: { userId, tag: oldTag } })) > 0;
	if (!exists) throw moodTagsServiceError.tagNotFoundError();

	await sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		await sequelize.query(
			`INSERT INTO "UserGameTags" ("userId", "gameId", "tag", "code", "createdAt")
			SELECT "userId", "gameId", :newTag, :newCode, now()
			FROM "UserGameTags"
			WHERE "userId" = :userId AND "tag" = :oldTag
			ON CONFLICT ("userId", "gameId", "tag") DO NOTHING`,
			{
				replacements: {
					userId,
					oldTag,
					newTag,
					newCode
				},
				transaction
			}
		);
		await UserGameTag.destroy({
			where: { userId, tag: oldTag },
			transaction
		});
		await renameTagActivities(
			userId,
			oldTag,
			{ tag: newTag, code: newCode },
			transaction
		);

		const existingMeta = await MoodTagMeta.findOne({
			where: { userId, tag: oldTag },
			transaction
		});
		const targetMeta = await MoodTagMeta.findOne({
			where: { userId, tag: newTag },
			transaction
		});
		if (existingMeta) {
			if (targetMeta) {
				await targetMeta.update(
					{
						description:
							targetMeta.description || existingMeta.description,
						icon: targetMeta.icon ?? existingMeta.icon,
						color: targetMeta.color ?? existingMeta.color,
						favoriteOrder: earliestFavoriteOrder(
							targetMeta.favoriteOrder,
							existingMeta.favoriteOrder
						)
					},
					{ transaction }
				);
				await existingMeta.destroy({ transaction });
				await compactFavoriteOrder(userId, transaction);
			} else {
				await existingMeta.update({ tag: newTag }, { transaction });
			}
		}
	});
}

function earliestFavoriteOrder(...orders: (number | null)[]) {
	const favorites = orders.filter(order => typeof order === "number");
	return favorites.length > 0 ? Math.min(...favorites) : null;
}

async function compactFavoriteOrder(userId: string, transaction: Transaction) {
	await sequelize.query(
		`UPDATE "MoodTagMetas" AS "meta"
		SET "favoriteOrder" = "ranked"."position" - 1
		FROM (
			SELECT "id", ROW_NUMBER() OVER (ORDER BY "favoriteOrder" ASC, "id" ASC) AS "position"
			FROM "MoodTagMetas"
			WHERE "userId" = :userId AND "favoriteOrder" IS NOT NULL
		) AS "ranked"
		WHERE "meta"."id" = "ranked"."id"
			AND "meta"."favoriteOrder" <> "ranked"."position" - 1`,
		{ replacements: { userId }, transaction }
	);
}

export async function deleteTag(userId: string, rawTag: string) {
	const tag = normalizeTag(rawTag);
	if (!tag) throw moodTagsServiceError.invalidTagError("empty");

	const usageCount = await UserGameTag.count({ where: { userId, tag } });
	const metaCount = await MoodTagMeta.count({ where: { userId, tag } });
	if (usageCount === 0 && metaCount === 0)
		throw moodTagsServiceError.tagNotFoundError();

	await sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		await UserGameTag.destroy({ where: { userId, tag }, transaction });
		await deleteTagActivities(userId, tag, transaction);
		await MoodTagMeta.destroy({ where: { userId, tag }, transaction });
		await compactFavoriteOrder(userId, transaction);
	});
}

export async function findGameIdsByTags(
	userId: string,
	tags: readonly string[]
): Promise<string[]> {
	const normalized = normalizeTags(tags);
	if (normalized.length === 0) return [];

	const rows = (await sequelize.query(
		`SELECT "gameId" FROM "UserGameTags"
		WHERE "userId" = :userId AND "tag" IN (:tags)
		GROUP BY "gameId"
		HAVING COUNT(DISTINCT "tag") = :tagCount`,
		{
			replacements: {
				userId,
				tags: normalized,
				tagCount: normalized.length
			},
			type: QueryTypes.SELECT
		}
	)) as { gameId: string }[];

	return rows.map(r => r.gameId);
}

export function taggedGameIdsFilter(
	userId: string,
	tags: readonly string[]
): WhereOperators {
	const normalized = normalizeTags(tags);
	if (normalized.length === 0) return { [Op.in]: [] };

	const escapedTags = normalized.map(tag => sequelize.escape(tag)).join(", ");
	return {
		[Op.in]: literal(
			`(SELECT "gameId" FROM "UserGameTags" WHERE "userId" = ${sequelize.escape(userId)} AND "tag" IN (${escapedTags}) GROUP BY "gameId" HAVING COUNT(DISTINCT "tag") = ${normalized.length})`
		)
	};
}

export async function findTagsForGames(
	userId: string,
	gameIds: readonly string[]
): Promise<Map<string, string[]>> {
	if (gameIds.length === 0) return new Map();
	const rows = await UserGameTag.findAll({
		where: { userId, gameId: { [Op.in]: [...gameIds] } },
		attributes: ["gameId", "tag"],
		order: [
			["tag", "ASC"],
			["id", "ASC"]
		],
		raw: true
	});
	const map = new Map<string, string[]>();
	for (const row of rows) {
		const arr = map.get(row.gameId) ?? [];
		arr.push(row.tag);
		map.set(row.gameId, arr);
	}
	return map;
}

export async function existsByGameId(
	gameId: string,
	transaction?: Transaction
) {
	return (
		(await UserGameTag.findOne({
			where: { gameId: gameId },
			attributes: ["id"],
			transaction
		})) !== null
	);
}

export async function findGameTagsForDataExport(userId: string) {
	return UserGameTag.findAll({
		where: { userId },
		attributes: ["gameId", "tag", "createdAt"],
		order: CHRONOLOGICAL_ORDER
	});
}

export async function findTagMetasForDataExport(userId: string) {
	return MoodTagMeta.findAll({
		where: { userId },
		order: CHRONOLOGICAL_ORDER
	});
}

export async function replaceFavoriteTags(
	userId: string,
	rawTags: readonly string[]
) {
	if (rawTags.length > MAX_FAVORITE_TAGS)
		throw moodTagsServiceError.tooManyFavoritesError(MAX_FAVORITE_TAGS);
	const tags = rawTags.map(normalizeValidTag);
	const duplicated = tags.find((tag, index) => tags.indexOf(tag) !== index);
	if (duplicated !== undefined)
		throw moodTagsServiceError.duplicatedFavoriteError(duplicated);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const owned = await findTagNamesByUser(userId, transaction);
		const unknown = tags.filter(tag => !owned.has(tag));
		if (unknown.length > 0)
			throw moodTagsServiceError.unknownFavoriteTagError(unknown);

		await MoodTagMeta.update(
			{ favoriteOrder: null },
			{
				where: { userId, favoriteOrder: { [Op.ne]: null } },
				transaction
			}
		);
		if (tags.length > 0)
			await sequelize.query(
				`INSERT INTO "MoodTagMetas" ("userId", "tag", "favoriteOrder", "createdAt", "updatedAt")
				SELECT :userId, "favorite"."tag", "favorite"."position" - 1, now(), now()
				FROM unnest(ARRAY[:tags]::varchar[]) WITH ORDINALITY AS "favorite"("tag", "position")
				ON CONFLICT ("userId", "tag")
				DO UPDATE SET "favoriteOrder" = EXCLUDED."favoriteOrder", "updatedAt" = now()`,
				{ replacements: { userId, tags }, transaction }
			);
		return tags;
	});
}

export async function findFavoriteTagsByUser(userId: string) {
	return MoodTagMeta.findAll({
		where: { userId, favoriteOrder: { [Op.ne]: null } },
		attributes: ["tag", "description", "icon", "color"],
		order: [
			["favoriteOrder", "ASC"],
			["id", "ASC"]
		]
	});
}

function publicPairsCte(codeCondition: string | null) {
	const codeWhere = codeCondition ? `WHERE ${codeCondition}` : "";
	return `"publicPairs" AS (
			SELECT "vote"."code", "vote"."gameId", COUNT(DISTINCT "vote"."userId")::int AS "players"
			FROM ${COMMUNITY_VOTES_FROM}
			${ACTIVE_VOTED_GAME_JOIN}
			${codeWhere}
			GROUP BY "vote"."code", "vote"."gameId"
			HAVING COUNT(DISTINCT "vote"."userId") >= :minPlayers
		)`;
}

const PUBLIC_VOTES_FROM = `"publicPairs"
	JOIN "UserGameTags" AS "vote"
		ON "vote"."code" = "publicPairs"."code" AND "vote"."gameId" = "publicPairs"."gameId"
	JOIN "Users" AS "voter" ON "voter"."id" = "vote"."userId" AND "voter"."isActive" = true`;

async function findCommunityNameByCode(codes: readonly string[]) {
	if (codes.length === 0) return new Map<string, string>();
	const rows = await sequelize.query<TagIdentity>(
		`WITH ${publicPairsCte(`"vote"."code" IN (:codes)`)}
		SELECT DISTINCT ON ("vote"."code") "vote"."code", "vote"."tag"
		FROM ${PUBLIC_VOTES_FROM}
		GROUP BY "vote"."code", "vote"."tag"
		ORDER BY "vote"."code",
			COUNT(DISTINCT "vote"."userId") DESC,
			LENGTH("vote"."tag") ASC,
			"vote"."tag" ASC`,
		{
			replacements: {
				codes: [...codes],
				minPlayers: COMMUNITY_TAG_MIN_PLAYERS
			},
			type: QueryTypes.SELECT
		}
	);
	return new Map(rows.map(row => [row.code, row.tag]));
}

async function findVisibleGameTagRows(
	gameId: string,
	viewerId: string | undefined
) {
	const rows = await sequelize.query<GameCommunityTagRow>(
		`SELECT "vote"."code",
			COUNT(DISTINCT "vote"."userId")::int AS "players",
			COALESCE(
				ARRAY_AGG("vote"."tag" ORDER BY LENGTH("vote"."tag"), "vote"."tag")
					FILTER (WHERE "vote"."userId" = :viewerId),
				'{}'
			) AS "myTags"
		FROM ${COMMUNITY_VOTES_FROM}
		WHERE "vote"."gameId" = :gameId
		GROUP BY "vote"."code"
		HAVING COUNT(DISTINCT "vote"."userId") >= :minPlayers
			OR COALESCE(BOOL_OR("vote"."userId" = :viewerId), false)
		ORDER BY "players" DESC, "vote"."code" ASC`,
		{
			replacements: {
				gameId,
				viewerId: viewerId ?? null,
				minPlayers: COMMUNITY_TAG_MIN_PLAYERS
			},
			type: QueryTypes.SELECT
		}
	);

	const publicTags = rows
		.filter(row => row.players >= COMMUNITY_TAG_MIN_PLAYERS)
		.slice(0, GAME_COMMUNITY_TAGS_LIMIT);
	const shownCodes = new Set(publicTags.map(row => row.code));
	const ownHiddenTags = rows.filter(
		row => row.myTags.length > 0 && !shownCodes.has(row.code)
	);
	return [...publicTags, ...ownHiddenTags];
}

export async function findGameCommunityTags(
	gameId: string,
	viewerId: string | undefined
): Promise<GameCommunityTag[]> {
	if (!(await gamesService.existsActiveGameById(gameId)))
		throw moodTagsServiceError.gameNotFoundError();

	const rows = await findVisibleGameTagRows(gameId, viewerId);
	const [communityNames, viewerTags] = await Promise.all([
		findCommunityNameByCode(rows.map(row => row.code)),
		viewerId ? findTagsByUser(viewerId) : []
	]);
	const viewerVersions = ownTagVersionByCode(viewerTags);

	return rows.map(row => ({
		...row,
		tag: row.myTags[0] ?? communityNames.get(row.code) ?? row.code,
		myVersion: viewerVersions.get(row.code) ?? null
	}));
}

async function findCommunityTagStats(
	limit: number,
	searchCondition: string | null = null,
	exactCode = ""
): Promise<CommunityTagStats[]> {
	const rows = await sequelize.query<CommunityTagStatsRow>(
		`WITH ${publicPairsCte(searchCondition)}
		SELECT "publicPairs"."code",
			COUNT(DISTINCT "publicPairs"."gameId")::int AS "games",
			COUNT(DISTINCT "vote"."userId")::int AS "players"
		FROM ${PUBLIC_VOTES_FROM}
		GROUP BY "publicPairs"."code"
		ORDER BY ("publicPairs"."code" = :exactCode) DESC, "games" DESC, "players" DESC, "publicPairs"."code" ASC
		LIMIT :limit`,
		{
			replacements: {
				minPlayers: COMMUNITY_TAG_MIN_PLAYERS,
				exactCode,
				limit
			},
			type: QueryTypes.SELECT
		}
	);
	const names = await findCommunityNameByCode(rows.map(row => row.code));
	return rows.map(row => ({ ...row, tag: names.get(row.code) ?? row.code }));
}

export async function findPopularCommunityTags(limit: number) {
	return findCommunityTagStats(limit);
}

export async function searchCommunityTags(search: string, limit: number) {
	const code = toTagCode(search);
	if (!code) return [];
	const sameCode = `"vote"."code" = :exactCode`;
	const textMatch = buildTextSearchSqlCondition(search, "vote.code");
	const condition = textMatch ? `(${sameCode} OR (${textMatch}))` : sameCode;
	return findCommunityTagStats(limit, condition, code);
}

export async function findPublicGamesByTag(
	rawCode: string,
	page: TagGamesQuery
): Promise<TaggedGamesPage> {
	const code = toTagCode(rawCode);
	const taggedGamesCte = `WITH ${publicPairsCte(`"vote"."code" = :code`)}`;
	const replacements = {
		code,
		minPlayers: COMMUNITY_TAG_MIN_PLAYERS,
		limit: page.limit,
		offset: page.offset
	};
	const [names, totalRows, rows] = await Promise.all([
		findCommunityNameByCode([code]),
		sequelize.query<TotalRow>(
			`${taggedGamesCte}
			SELECT COUNT(*)::int AS "total" FROM "publicPairs"`,
			{ replacements, type: QueryTypes.SELECT }
		),
		sequelize.query<PublicTaggedGameRow>(
			`${taggedGamesCte}
			SELECT "publicPairs"."gameId", "publicPairs"."players"
			FROM "publicPairs"
			JOIN "Games" AS "game" ON "game"."id" = "publicPairs"."gameId"
			ORDER BY "publicPairs"."players" DESC, "game"."title" ASC, "game"."id" ASC
			LIMIT :limit OFFSET :offset`,
			{ replacements, type: QueryTypes.SELECT }
		)
	]);

	const games = await gamesService.findActiveGamesWithRatioByIds(
		rows.map(row => row.gameId)
	);
	const gameById = new Map(games.map(game => [game.id, game]));
	return {
		tag: names.get(code) ?? normalizeTag(rawCode),
		code,
		total: totalRows[0]?.total ?? 0,
		games: rows.flatMap(row => {
			const game = gameById.get(row.gameId);
			return game ? [{ game, players: row.players }] : [];
		})
	};
}
