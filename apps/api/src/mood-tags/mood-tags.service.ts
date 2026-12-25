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
	FAVORITE_TAG_PREVIEW_GAMES,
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
	type FavoriteTaggedGamesPage,
	type GameCommunityTag,
	type GameCommunityTagRow,
	type OwnTaggedGamesPage,
	type PublicTaggedGameRow,
	type ReplacedGameTags,
	type TagDetails,
	type TaggedGameIdRow,
	type TaggedGamePreviewRow,
	type TaggedGamesPage,
	type TaggedGamesSlice,
	type TagIdentity,
	type TotalRow,
	type UserTagRow
} from "./mood-tags.interface";
import { type TagGamesQuery } from "./schemas/tag-games-query.schema";
import { UserGameTag } from "./user-game-tag.model";
import { isReadableTag } from "./utils/is-readable-tag.util";
import { normalizeTag } from "./utils/normalize-tag.util";
import { toTagCode } from "./utils/to-tag-code.util";
import { toTagCodes, toTagIdentities } from "./utils/to-tag-identities.util";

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

async function findTagNamesByCode(userId: string, transaction?: Transaction) {
	const rows = await sequelize.query<TagIdentity>(
		`SELECT "code", "tag" FROM "UserGameTags" WHERE "userId" = :userId
		UNION
		SELECT "code", "tag" FROM "MoodTagMetas" WHERE "userId" = :userId`,
		{ replacements: { userId }, type: QueryTypes.SELECT, transaction }
	);
	return new Map(rows.map(row => [row.code, row.tag]));
}

async function findOwnTag(
	userId: string,
	rawTag: string,
	transaction?: Transaction
): Promise<TagIdentity> {
	const code = toTagCode(normalizeValidTag(rawTag));
	const tag = (await findTagNamesByCode(userId, transaction)).get(code);
	if (tag === undefined) throw moodTagsServiceError.tagNotFoundError();
	return { tag, code };
}

function assertWithinTagLimit(
	ownedNames: ReadonlyMap<string, string>,
	tags: readonly TagIdentity[],
	unlimited: boolean
) {
	if (unlimited) return;
	const newTags = tags.filter(({ code }) => !ownedNames.has(code));
	if (newTags.length > 0 && ownedNames.size + newTags.length > FREE_TAG_LIMIT)
		throw moodTagsServiceError.limitReachedError(FREE_TAG_LIMIT);
}

function assertNewNamesAreValid(names: readonly string[]) {
	if (names.some(name => name.length > MAX_NEW_TAG_LENGTH))
		throw moodTagsServiceError.invalidTagError("too long");
	const unreadable = names.filter(name => !isReadableTag(name));
	if (unreadable.length > 0)
		throw moodTagsServiceError.unreadableTagError(unreadable);
}

function withOwnNames(
	ownedNames: ReadonlyMap<string, string>,
	tags: readonly TagIdentity[]
) {
	return tags.map(({ tag, code }) => ({
		tag: ownedNames.get(code) ?? tag,
		code
	}));
}

async function showTagAs(
	userId: string,
	{ tag, code }: TagIdentity,
	transaction: Transaction
) {
	const where = { userId, code };
	await UserGameTag.update({ tag }, { where, transaction });
	await MoodTagMeta.update({ tag }, { where, transaction });
	await renameTagActivities(userId, code, { tag, code }, transaction);
}

async function writeGameTags(
	userId: string,
	gameId: string,
	tags: TagIdentity[],
	transaction: Transaction
): Promise<ReplacedGameTags> {
	const current = await UserGameTag.findAll({
		where: { userId, gameId },
		attributes: ["tag", "code"],
		transaction
	});
	const currentCodes = new Set(current.map(row => row.code));
	const codes = new Set(tags.map(({ code }) => code));
	const removed = current
		.filter(row => !codes.has(row.code))
		.map(({ tag, code }) => ({ tag, code }));
	const added = tags.filter(({ code }) => !currentCodes.has(code));

	if (removed.length > 0)
		await UserGameTag.destroy({
			where: { userId, gameId, code: removed.map(({ code }) => code) },
			transaction
		});
	if (added.length > 0)
		await UserGameTag.bulkCreate(
			added.map(identity => ({ userId, gameId, ...identity })),
			{ transaction }
		);
	return { tags: tags.map(({ tag }) => tag), added, removed };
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

	const tags = toTagIdentities(rawTags);
	if (tags.length > MAX_TAGS_PER_GAME)
		throw moodTagsServiceError.tooManyTagsError(MAX_TAGS_PER_GAME);

	const unlimited = await resolveUnlimitedTags(user);
	const replaceUnderLock = async (activeTransaction: Transaction) => {
		await lockUserTags(userId, activeTransaction);
		const ownedNames = await findTagNamesByCode(userId, activeTransaction);
		assertNewNamesAreValid(
			tags
				.filter(({ code }) => !ownedNames.has(code))
				.map(({ tag }) => tag)
		);
		assertWithinTagLimit(ownedNames, tags, unlimited);
		return writeGameTags(
			userId,
			gameId,
			withOwnNames(ownedNames, tags),
			activeTransaction
		);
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
	const libraryGameIds = await findLibraryGameIds(userId, gameIds);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const { tag, code } = await findOwnTag(userId, rawTag, transaction);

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
				where: { userId, code },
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
			SELECT "code", MIN("tag") AS "tag", COUNT(*)::int AS "usageCount"
			FROM "UserGameTags"
			WHERE "userId" = :userId
			GROUP BY "code"
		),
		mtm AS (
			SELECT "code", "tag", "description", "favoriteOrder", "icon", "color"
			FROM "MoodTagMetas"
			WHERE "userId" = :userId
		)
		SELECT
			COALESCE(mtm."tag", ugt."tag") AS "tag",
			COALESCE(mtm."code", ugt."code") AS "code",
			COALESCE(ugt."usageCount", 0) AS "usageCount",
			mtm."description" AS "description",
			mtm."favoriteOrder" AS "favoriteOrder",
			mtm."icon" AS "icon",
			mtm."color" AS "color"
		FROM ugt
		FULL OUTER JOIN mtm ON mtm."code" = ugt."code"
		ORDER BY "usageCount" DESC, "tag" ASC`,
		{
			replacements: { userId },
			type: QueryTypes.SELECT
		}
	);
}

const TAGGED_GAMES_ORDER = '"game"."title" ASC, "game"."id" ASC';

export function gameVisibleToVisitorsSql(
	ownerIdSql: string,
	gameIdSql: string
) {
	const inLibrary = (publicOnly: boolean) =>
		`(${backlogService.gameInBacklogSql(ownerIdSql, gameIdSql, publicOnly)} OR ${gameShelfService.gameInShelfSql(ownerIdSql, gameIdSql, publicOnly)})`;
	return `(${inLibrary(true)} OR NOT ${inLibrary(false)})`;
}

function taggedGamesFromSql(codeCondition: string, publicOnly: boolean) {
	const onlyPublic = publicOnly
		? `AND ${gameVisibleToVisitorsSql('"vote"."userId"', '"vote"."gameId"')}`
		: "";
	return `FROM "UserGameTags" AS "vote"
		JOIN "Games" AS "game" ON "game"."id" = "vote"."gameId"
		WHERE "vote"."userId" = :userId AND ${codeCondition} ${onlyPublic}`;
}

async function findTaggedGames(
	userId: string,
	code: string,
	page: TagGamesQuery,
	publicOnly: boolean
): Promise<TaggedGamesSlice> {
	const taggedGamesFrom = taggedGamesFromSql(
		'"vote"."code" = :code',
		publicOnly
	);
	const replacements = {
		userId,
		code,
		limit: page.limit,
		offset: page.offset
	};
	const [totalRows, rows] = await Promise.all([
		sequelize.query<TotalRow>(
			`SELECT COUNT(*)::int AS "total" ${taggedGamesFrom}`,
			{ replacements, type: QueryTypes.SELECT }
		),
		sequelize.query<TaggedGameIdRow>(
			`SELECT "vote"."gameId" ${taggedGamesFrom}
			ORDER BY ${TAGGED_GAMES_ORDER}
			LIMIT :limit OFFSET :offset`,
			{ replacements, type: QueryTypes.SELECT }
		)
	]);

	const gameById = await findGamesById(rows);
	return {
		total: totalRows[0]?.total ?? 0,
		games: rows.flatMap(row => gameById.get(row.gameId) ?? [])
	};
}

async function findGamesById(rows: readonly TaggedGameIdRow[]) {
	const gameIds = new Set(rows.map(row => row.gameId));
	const games = await gamesService.findGamesWithRatioByIds([...gameIds]);
	return new Map(games.map(game => [game.id, game]));
}

export async function findGamesByOwnTag(
	userId: string,
	rawTag: string,
	page: TagGamesQuery
): Promise<OwnTaggedGamesPage> {
	const { tag, code } = await findOwnTag(userId, rawTag);
	const taggedGames = await findTaggedGames(userId, code, page, false);
	return { tag, code, ...taggedGames };
}

export async function findGamesByFavoriteTag(
	userId: string,
	rawCode: string,
	page: TagGamesQuery,
	publicOnly: boolean
): Promise<FavoriteTaggedGamesPage> {
	const favorite = await MoodTagMeta.findOne({
		where: {
			userId,
			code: toTagCode(rawCode),
			favoriteOrder: { [Op.ne]: null }
		},
		attributes: ["tag", "code", "description", "icon", "color"]
	});
	if (!favorite) throw moodTagsServiceError.tagNotFoundError();

	const taggedGames = await findTaggedGames(
		userId,
		favorite.code,
		page,
		publicOnly
	);
	return { favorite, ...taggedGames };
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
	const code = toTagCode(tag);
	const unlimited = await resolveUnlimitedTags(user);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const ownedNames = await findTagNamesByCode(userId, transaction);
		const ownName = ownedNames.get(code);
		if (ownName !== tag) assertNewNamesAreValid([tag]);
		assertWithinTagLimit(ownedNames, [{ tag, code }], unlimited);
		if (ownName !== undefined && ownName !== tag)
			await showTagAs(userId, { tag, code }, transaction);

		const meta = await MoodTagMeta.findOne({
			where: { userId, code },
			transaction
		});
		const savedDetails = {
			description:
				normalizeDescription(details.description) ??
				meta?.description ??
				null,
			icon: details.icon ?? meta?.icon ?? null,
			color: details.color ?? meta?.color ?? null
		};
		if (meta) await meta.update(savedDetails, { transaction });
		else
			await MoodTagMeta.create(
				{ userId, tag, code, ...savedDetails },
				{ transaction }
			);
		return { tag, code, ...savedDetails, created: ownName === undefined };
	});
}

export async function updateTagDetails(
	user: RequestUser,
	rawTag: string,
	details: TagDetails
) {
	const userId = user.id;
	const newTag = normalizeValidTag(rawTag);
	const code = toTagCode(newTag);
	const changedDetails = definedTagDetails(details);
	const unlimited = await resolveUnlimitedTags(user);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const ownedNames = await findTagNamesByCode(userId, transaction);
		const ownName = ownedNames.get(code);
		if (ownName === undefined) assertNewNamesAreValid([newTag]);
		assertWithinTagLimit(ownedNames, [{ tag: newTag, code }], unlimited);

		const [meta] = await MoodTagMeta.upsert(
			{ userId, tag: ownName ?? newTag, code, ...changedDetails },
			{ conflictFields: ["userId", "code"], transaction }
		);
		return meta;
	});
}

export async function renameTag(
	userId: string,
	rawOldTag: string,
	rawNewTag: string
): Promise<TagIdentity> {
	const oldCode = toTagCode(normalizeValidTag(rawOldTag));
	const newTag = normalizeTag(rawNewTag);
	if (!newTag) throw moodTagsServiceError.invalidTagError("empty");
	const renamed = { tag: newTag, code: toTagCode(newTag) };

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const ownedNames = await findTagNamesByCode(userId, transaction);
		const ownName = ownedNames.get(oldCode);
		if (ownName === undefined)
			throw moodTagsServiceError.tagNotFoundError();
		if (ownName === newTag) return renamed;
		assertNewNamesAreValid([newTag]);

		if (renamed.code !== oldCode)
			await moveTagInto(userId, oldCode, renamed, transaction);
		await showTagAs(userId, renamed, transaction);
		return renamed;
	});
}

async function moveTagInto(
	userId: string,
	oldCode: string,
	target: TagIdentity,
	transaction: Transaction
) {
	await sequelize.query(
		`INSERT INTO "UserGameTags" ("userId", "gameId", "tag", "code", "createdAt")
		SELECT "userId", "gameId", :newTag, :newCode, now()
		FROM "UserGameTags"
		WHERE "userId" = :userId AND "code" = :oldCode
		ON CONFLICT ("userId", "gameId", "code") DO NOTHING`,
		{
			replacements: {
				userId,
				oldCode,
				newTag: target.tag,
				newCode: target.code
			},
			transaction
		}
	);
	await UserGameTag.destroy({
		where: { userId, code: oldCode },
		transaction
	});
	await renameTagActivities(userId, oldCode, target, transaction);
	await moveTagMetaInto(userId, oldCode, target, transaction);
}

async function moveTagMetaInto(
	userId: string,
	oldCode: string,
	target: TagIdentity,
	transaction: Transaction
) {
	const movedMeta = await MoodTagMeta.findOne({
		where: { userId, code: oldCode },
		transaction
	});
	if (!movedMeta) return;
	const targetMeta = await MoodTagMeta.findOne({
		where: { userId, code: target.code },
		transaction
	});
	if (!targetMeta) {
		await movedMeta.update({ ...target }, { transaction });
		return;
	}
	await targetMeta.update(
		{
			description: targetMeta.description || movedMeta.description,
			icon: targetMeta.icon ?? movedMeta.icon,
			color: targetMeta.color ?? movedMeta.color,
			favoriteOrder: earliestFavoriteOrder(
				targetMeta.favoriteOrder,
				movedMeta.favoriteOrder
			)
		},
		{ transaction }
	);
	await movedMeta.destroy({ transaction });
	await compactFavoriteOrder(userId, transaction);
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
	await sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const { code } = await findOwnTag(userId, rawTag, transaction);
		await UserGameTag.destroy({ where: { userId, code }, transaction });
		await deleteTagActivities(userId, code, transaction);
		await MoodTagMeta.destroy({ where: { userId, code }, transaction });
		await compactFavoriteOrder(userId, transaction);
	});
}

export async function findGameIdsByTags(
	userId: string,
	tags: readonly string[]
): Promise<string[]> {
	const codes = toTagCodes(tags);
	if (codes.length === 0) return [];

	const rows = (await sequelize.query(
		`SELECT "gameId" FROM "UserGameTags"
		WHERE "userId" = :userId AND "code" IN (:codes)
		GROUP BY "gameId"
		HAVING COUNT(*) = :codeCount`,
		{
			replacements: {
				userId,
				codes,
				codeCount: codes.length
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
	const codes = toTagCodes(tags);
	if (codes.length === 0) return { [Op.in]: [] };

	const escapedCodes = codes.map(code => sequelize.escape(code)).join(", ");
	return {
		[Op.in]: literal(
			`(SELECT "gameId" FROM "UserGameTags" WHERE "userId" = ${sequelize.escape(userId)} AND "code" IN (${escapedCodes}) GROUP BY "gameId" HAVING COUNT(*) = ${codes.length})`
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
	const codes = tags.map(toTagCode);
	const duplicated = tags.find(
		(_, index) => codes.indexOf(codes[index]!) !== index
	);
	if (duplicated !== undefined)
		throw moodTagsServiceError.duplicatedFavoriteError(duplicated);

	return sequelize.transaction(async transaction => {
		await lockUserTags(userId, transaction);
		const ownedNames = await findTagNamesByCode(userId, transaction);
		const unknown = tags.filter(
			(_, index) => !ownedNames.has(codes[index]!)
		);
		if (unknown.length > 0)
			throw moodTagsServiceError.unknownFavoriteTagError(unknown);

		await MoodTagMeta.update(
			{ favoriteOrder: null },
			{
				where: { userId, favoriteOrder: { [Op.ne]: null } },
				transaction
			}
		);
		const names = codes.map(code => ownedNames.get(code)!);
		if (codes.length > 0)
			await sequelize.query(
				`INSERT INTO "MoodTagMetas" ("userId", "tag", "code", "favoriteOrder", "createdAt", "updatedAt")
				SELECT :userId, "favorite"."tag", "favorite"."code", "favorite"."position" - 1, now(), now()
				FROM unnest(ARRAY[:names]::varchar[], ARRAY[:codes]::varchar[]) WITH ORDINALITY AS "favorite"("tag", "code", "position")
				ON CONFLICT ("userId", "code")
				DO UPDATE SET "favoriteOrder" = EXCLUDED."favoriteOrder", "updatedAt" = now()`,
				{ replacements: { userId, names, codes }, transaction }
			);
		return names;
	});
}

async function findTaggedGamePreviews(
	userId: string,
	codes: readonly string[],
	publicOnly: boolean
) {
	return sequelize.query<TaggedGamePreviewRow>(
		`SELECT "code", "gameId", "total"
		FROM (
			SELECT "vote"."code", "vote"."gameId",
				COUNT(*) OVER (PARTITION BY "vote"."code")::int AS "total",
				ROW_NUMBER() OVER (
					PARTITION BY "vote"."code" ORDER BY ${TAGGED_GAMES_ORDER}
				) AS "position"
			${taggedGamesFromSql('"vote"."code" IN (:codes)', publicOnly)}
		) AS "ranked"
		WHERE "position" <= :limit
		ORDER BY "code", "position"`,
		{
			replacements: {
				userId,
				codes: [...codes],
				limit: FAVORITE_TAG_PREVIEW_GAMES
			},
			type: QueryTypes.SELECT
		}
	);
}

export async function findFavoriteTagsByUser(
	userId: string,
	publicOnly: boolean
): Promise<FavoriteTaggedGamesPage[]> {
	const favorites = await MoodTagMeta.findAll({
		where: { userId, favoriteOrder: { [Op.ne]: null } },
		attributes: ["tag", "code", "description", "icon", "color"],
		order: [
			["favoriteOrder", "ASC"],
			["id", "ASC"]
		]
	});
	if (favorites.length === 0) return [];

	const previews = await findTaggedGamePreviews(
		userId,
		favorites.map(favorite => favorite.code),
		publicOnly
	);
	const gameById = await findGamesById(previews);
	return favorites.map(favorite => {
		const rows = previews.filter(row => row.code === favorite.code);
		return {
			favorite,
			total: rows[0]?.total ?? 0,
			games: rows.flatMap(row => gameById.get(row.gameId) ?? [])
		};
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
	const viewerVersions = new Map(
		viewerTags.map(({ code, tag }) => [code, tag])
	);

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
