import { literal, Op, QueryTypes, type Transaction } from "sequelize";

import * as backlogService from "../../backlog/backlog.service";
import { PinoLogger } from "../../common/logger/pino.logger";
import { acquireAdvisoryLock } from "../../common/utils/acquire-advisory-lock.util";
import { sequelize } from "../../database/sequelize.database";
import * as gameShelfService from "../../game-shelf/game-shelf.service";
import * as moodTagsService from "../../mood-tags/mood-tags.service";
import { sectionVisibleToViewerSql } from "../../users/helpers/visibility.helper";
import {
	GAMES_TAGGED_TYPE,
	TAG_ACTIVITY_GAMES_LIMIT,
	TAG_ACTIVITY_GROUPING_MINUTES
} from "../activity.constants";
import {
	type ActivityTaggedGameRow,
	type ActivityTaggedGames,
	type ActivityTagReference,
	type GameTagChanges
} from "../activity.interface";
import { Activity } from "../activity.model";
import { type TaggedGamesByActivity } from "../activity.types";
import { ActivityTag } from "../targets/activity-tag.model";
import { ActivityTagGame } from "../targets/activity-tag-game.model";

const MINUTE_MS = 60 * 1000;

const logger = new PinoLogger("Tag Activities Service");

export function recordGamesTagged(
	userId: string,
	reference: ActivityTagReference,
	gameIds: readonly string[]
) {
	if (gameIds.length === 0) return;
	persistGamesTagged(userId, reference, gameIds).catch(error =>
		logFailure("recordGamesTagged", error)
	);
}

export function recordGameTagChanges(
	userId: string,
	gameId: string,
	changes: GameTagChanges
) {
	persistGameTagChanges(userId, gameId, changes).catch(error =>
		logFailure("recordGameTagChanges", error)
	);
}

export function removeGamesTagged(
	userId: string,
	code: string,
	gameIds: readonly string[]
) {
	if (gameIds.length === 0) return;
	persistGamesUntagged(userId, code, gameIds).catch(error =>
		logFailure("removeGamesTagged", error)
	);
}

export async function renameTagActivities(
	userId: string,
	oldCode: string,
	reference: ActivityTagReference,
	transaction: Transaction
) {
	await lockTagActivities(userId, transaction);
	const activityTags = await findActivityTags(userId, oldCode, transaction);
	if (activityTags.length === 0) return;
	await ActivityTag.update(
		{ tag: reference.tag, code: reference.code },
		{ where: { id: idsOf(activityTags) }, transaction }
	);
}

export async function deleteTagActivities(
	userId: string,
	code: string,
	transaction: Transaction
) {
	await lockTagActivities(userId, transaction);
	const activityTags = await findActivityTags(userId, code, transaction);
	await destroyActivitiesOf(activityTags, transaction);
}

function logFailure(operation: string, error: unknown) {
	logger.warn(operation, "failed", {
		error: error instanceof Error ? error.message : String(error)
	});
}

async function lockTagActivities(userId: string, transaction: Transaction) {
	await acquireAdvisoryLock(`tag-activities:${userId}`, transaction);
}

function idsOf(activityTags: ActivityTag[]) {
	return activityTags.map(activityTag => activityTag.id);
}

async function persistGamesTagged(
	userId: string,
	reference: ActivityTagReference,
	gameIds: readonly string[]
) {
	await sequelize.transaction(async transaction => {
		await lockTagActivities(userId, transaction);
		const newGameIds = await findUnrecordedGameIds(
			userId,
			reference.code,
			gameIds,
			transaction
		);
		if (newGameIds.length === 0) return;

		const activityTag =
			(await findRecentActivityTag(
				userId,
				reference.code,
				transaction
			)) ?? (await createActivityTag(userId, reference, transaction));
		await addGames(activityTag, newGameIds, transaction);
		await dropGamesWithoutTag(
			userId,
			reference.code,
			[activityTag],
			newGameIds,
			transaction
		);
	});
}

async function persistGameTagChanges(
	userId: string,
	gameId: string,
	{ added, removed }: GameTagChanges
) {
	for (const { code } of removed)
		await persistGamesUntagged(userId, code, [gameId]);
	for (const reference of added)
		await persistGamesTagged(userId, reference, [gameId]);
}

async function persistGamesUntagged(
	userId: string,
	code: string,
	gameIds: readonly string[]
) {
	await sequelize.transaction(async transaction => {
		await lockTagActivities(userId, transaction);
		const activityTags = await findActivityTags(userId, code, transaction);
		await dropGamesWithoutTag(
			userId,
			code,
			activityTags,
			gameIds,
			transaction
		);
	});
}

async function findActivityTags(
	userId: string,
	code: string,
	transaction: Transaction
) {
	return ActivityTag.findAll({
		where: { code },
		include: [
			{
				model: Activity,
				attributes: [],
				where: { userId },
				required: true
			}
		],
		transaction
	});
}

async function findRecentActivityTag(
	userId: string,
	code: string,
	transaction: Transaction
) {
	const groupingStart = new Date(
		Date.now() - TAG_ACTIVITY_GROUPING_MINUTES * MINUTE_MS
	);
	return ActivityTag.findOne({
		where: { code },
		include: [
			{
				model: Activity,
				attributes: ["id"],
				where: { userId, createdAt: { [Op.gte]: groupingStart } },
				required: true
			}
		],
		order: [
			[Activity, "createdAt", "DESC"],
			[Activity, "id", "DESC"]
		],
		lock: { level: transaction.LOCK.UPDATE, of: Activity },
		transaction
	});
}

async function createActivityTag(
	userId: string,
	{ tag, code }: ActivityTagReference,
	transaction: Transaction
) {
	const activity = await Activity.create(
		{ userId, type: GAMES_TAGGED_TYPE },
		{ transaction }
	);
	return ActivityTag.create(
		{ activityId: activity.id, tag, code },
		{ transaction }
	);
}

async function findUnrecordedGameIds(
	userId: string,
	code: string,
	gameIds: readonly string[],
	transaction: Transaction
) {
	const activityTags = await findActivityTags(userId, code, transaction);
	const recorded = await ActivityTagGame.findAll({
		where: { activityTagId: idsOf(activityTags), gameId: [...gameIds] },
		attributes: ["gameId"],
		transaction
	});
	const recordedIds = new Set(recorded.map(({ gameId }) => gameId));
	return [...new Set(gameIds)].filter(gameId => !recordedIds.has(gameId));
}

async function addGames(
	activityTag: ActivityTag,
	gameIds: string[],
	transaction: Transaction
) {
	const startedAt = Date.now();
	await ActivityTagGame.bulkCreate(
		gameIds.map((gameId, index) => ({
			activityTagId: activityTag.id,
			gameId,
			createdAt: new Date(startedAt + index)
		})),
		{ transaction }
	);
}

async function dropGamesWithoutTag(
	userId: string,
	code: string,
	activityTags: ActivityTag[],
	gameIds: readonly string[],
	transaction: Transaction
) {
	if (activityTags.length === 0) return;
	await ActivityTagGame.destroy({
		where: {
			activityTagId: idsOf(activityTags),
			gameId: [...gameIds],
			[Op.not]: [
				{ gameId: moodTagsService.taggedGameIdsFilter(userId, [code]) }
			]
		},
		transaction
	});
	await destroyActivitiesWithoutGames(activityTags, transaction);
}

async function destroyActivitiesWithoutGames(
	activityTags: ActivityTag[],
	transaction: Transaction
) {
	const remainingGames = await ActivityTagGame.findAll({
		where: { activityTagId: idsOf(activityTags) },
		attributes: ["activityTagId"],
		group: ["activityTagId"],
		transaction
	});
	const idsWithGames = new Set(
		remainingGames.map(({ activityTagId }) => activityTagId)
	);
	await destroyActivitiesOf(
		activityTags.filter(({ id }) => !idsWithGames.has(id)),
		transaction
	);
}

async function destroyActivitiesOf(
	activityTags: ActivityTag[],
	transaction: Transaction
) {
	if (activityTags.length === 0) return;
	await Activity.destroy({
		where: { id: activityTags.map(({ activityId }) => activityId) },
		transaction
	});
}

function gameVisibleToVisitorsSql(ownerIdSql: string, gameIdSql: string) {
	const inLibrary = (publicOnly: boolean) =>
		`(${backlogService.gameInBacklogSql(ownerIdSql, gameIdSql, publicOnly)} OR ${gameShelfService.gameInShelfSql(ownerIdSql, gameIdSql, publicOnly)})`;
	return `(${inLibrary(true)} OR NOT ${inLibrary(false)})`;
}

export function tagActivityVisibleCondition(viewerId?: string) {
	const ownerIdSql = '"Activity"."userId"';
	const ownActivity = viewerId
		? `${ownerIdSql} = ${sequelize.escape(viewerId)} OR `
		: "";
	const hasVisibleGame = `EXISTS (SELECT 1 FROM "ActivityTags" AS "visible_tag" INNER JOIN "ActivityTagGames" AS "visible_game" ON "visible_game"."activityTagId" = "visible_tag"."id" WHERE "visible_tag"."activityId" = "Activity"."id" AND ${gameVisibleToVisitorsSql(ownerIdSql, '"visible_game"."gameId"')})`;
	const ownerAllows = sectionVisibleToViewerSql("tag", viewerId, ownerIdSql);
	return literal(
		`("Activity"."type" <> '${GAMES_TAGGED_TYPE}' OR ${ownActivity}(${ownerAllows} AND ${hasVisibleGame}))`
	);
}

export async function findTaggedGamesByActivity(
	activities: readonly Activity[],
	viewerId?: string
): Promise<TaggedGamesByActivity> {
	const activityIds = activities
		.filter(({ type }) => type === GAMES_TAGGED_TYPE)
		.map(({ id }) => id);
	if (activityIds.length === 0) return new Map();

	const rows = await sequelize.query<ActivityTaggedGameRow>(
		`WITH "visibleGames" AS (
			SELECT "activityTag"."activityId",
				"tagGame"."gameId",
				COUNT(*) OVER (PARTITION BY "activityTag"."activityId")::int AS "gamesCount",
				ROW_NUMBER() OVER (
					PARTITION BY "activityTag"."activityId"
					ORDER BY "tagGame"."createdAt" DESC, "tagGame"."id" DESC
				) AS "recency"
			FROM "ActivityTags" AS "activityTag"
			JOIN "Activities" AS "activity" ON "activity"."id" = "activityTag"."activityId"
			JOIN "ActivityTagGames" AS "tagGame" ON "tagGame"."activityTagId" = "activityTag"."id"
			WHERE "activityTag"."activityId" IN (:activityIds)
				AND ("activity"."userId" = :viewerId OR ${gameVisibleToVisitorsSql('"activity"."userId"', '"tagGame"."gameId"')})
		)
		SELECT "visibleGames"."activityId", "visibleGames"."gamesCount",
			"game"."id", "game"."title", "game"."code", "game"."coverUrl", "game"."backgroundUrl"
		FROM "visibleGames"
		JOIN "Games" AS "game" ON "game"."id" = "visibleGames"."gameId"
		WHERE "visibleGames"."recency" <= :gamesLimit
		ORDER BY "visibleGames"."activityId", "visibleGames"."recency"`,
		{
			replacements: {
				activityIds,
				viewerId: viewerId ?? null,
				gamesLimit: TAG_ACTIVITY_GAMES_LIMIT
			},
			type: QueryTypes.SELECT
		}
	);
	return groupByActivity(rows);
}

function groupByActivity(rows: ActivityTaggedGameRow[]) {
	const gamesByActivity = new Map<string, ActivityTaggedGames>();
	for (const { activityId, gamesCount, ...game } of rows) {
		const taggedGames = gamesByActivity.get(activityId) ?? {
			gamesCount,
			games: []
		};
		taggedGames.games.push(game);
		gamesByActivity.set(activityId, taggedGames);
	}
	return gamesByActivity;
}
