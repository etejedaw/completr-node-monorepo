import { type Request, type Response } from "express";

import * as activityService from "../activity/activity.service";
import { recordGameTagChanges } from "../activity/services/tag-activities.service";
import * as backlogProgressService from "../backlog-progress/backlog-progress.service";
import { type RequestUser } from "../common/interfaces/request-user.interface";
import { type ExportFormat } from "../common/types/export-format.types";
import { sendExport } from "../common/utils/send-export.util";
import * as coopRunsService from "../coop-runs/coop-runs.service";
import { type GamePlatinum } from "../game-platinum/game-platinum.model";
import {
	gamePlatinumPublicSerializer,
	gamePlatinumSerializer
} from "../game-platinum/game-platinum.serializer";
import * as gamePlatinumService from "../game-platinum/game-platinum.service";
import * as moodTagsService from "../mood-tags/mood-tags.service";
import * as reviewsService from "../reviews/reviews.service";
import { canView } from "../users/helpers/visibility.helper";
import { type User } from "../users/user.model";
import {
	BACKLOG_EXPORT_COLUMNS,
	backlogToExportRow
} from "./backlog.export-row.mapper";
import {
	backlogPublicSerializer,
	backlogSerializer,
	compilationPromptSerializer
} from "./backlog.serializer";
import * as backlogService from "./backlog.service";
import { type BulkDeleteBacklogDto } from "./dtos/bulk-delete-backlog.dto";
import { type BulkUpdateBacklogDto } from "./dtos/bulk-update-backlog.dto";
import { type RegisterBacklogDto } from "./dtos/register-backlog.dto";
import { type UpdateBacklogDto } from "./dtos/update-backlog.dto";
import { type BacklogBulkQuery } from "./schemas/backlog-bulk-query.schema";
import { type BacklogExportQuery } from "./schemas/backlog-export-query.schema";
import { type BacklogIdParams } from "./schemas/backlog-id-params.schema";
import { type BacklogQuery } from "./schemas/backlog-query.schema";
import * as backlogCompilationService from "./services/backlog-compilation.service";

export async function postBacklog(request: Request, response: Response) {
	const registerBacklog = request.locals.body as RegisterBacklogDto;
	const user = request.locals.user as RequestUser;

	const { backlog: backlogEntry, ...extras } =
		await backlogService.createBacklog(user, registerBacklog);
	const backlogPlain = backlogEntry.get({ plain: true });
	const { gameId } = backlogEntry;

	activityService.record(user.id, "backlog_added", gameId);
	if (extras.reviewCreated)
		activityService.record(user.id, "game_reviewed", gameId);
	if (extras.addedToQueue)
		activityService.record(user.id, "queue_added", gameId);
	if (extras.addedToShelf)
		activityService.record(user.id, "shelf_added", gameId);

	if (extras.tagChanges)
		recordGameTagChanges(user.id, gameId, extras.tagChanges);

	const data = { backlog: backlogSerializer(backlogPlain) };
	return response.status(201).json({ data });
}

export async function getMeBacklog(request: Request, response: Response) {
	const user = request.locals.user as RequestUser;
	const query = request.locals.query as BacklogQuery;

	const { rows, total } = await backlogService.findBacklogByUserId(
		user.id,
		query
	);
	const backlogPlain = rows.map(backlog => backlog.get({ plain: true }));

	const gameIds = backlogPlain.map(entry => entry.gameId);
	const reviewByGameId =
		gameIds.length > 0
			? await reviewsService.findReviewContentByUserAndGameIds(
					user.id,
					gameIds
				)
			: new Map<
					string,
					{ content: string | null; rating: number | null }
				>();
	const moodTagsByGameId = await moodTagsService.findTagsForGames(
		user.id,
		gameIds
	);
	const latestProgressByBacklog =
		await backlogProgressService.findLatestProgressForBacklogs(
			backlogPlain.map(e => e.id)
		);
	const coopMembersByBacklog =
		await coopRunsService.findMembersForManyBacklogs(
			backlogPlain.map(e => e.id)
		);
	const platinumByGameId = await gamePlatinumService.findPlatinumsForGames(
		user.id,
		gameIds
	);

	const data = {
		backlog: backlogPlain.map(entry => {
			const platinum = platinumByGameId.get(entry.gameId);
			return backlogSerializer(
				entry,
				reviewByGameId.get(entry.gameId),
				moodTagsByGameId.get(entry.gameId),
				latestProgressByBacklog.get(entry.id),
				coopMembersByBacklog.get(entry.id),
				platinum ? gamePlatinumSerializer(platinum) : null
			);
		}),
		total
	};
	return response.status(200).json({ data });
}

export async function getMeBacklogExport(request: Request, response: Response) {
	const user = request.locals.user as RequestUser;
	const format = request.locals.exportFormat as ExportFormat;
	const query = request.locals.query as BacklogExportQuery;

	const entries = await backlogService.findBacklogForExport(user.id, query);

	return sendExport(response, {
		resource: "backlog",
		format,
		columns: BACKLOG_EXPORT_COLUMNS,
		rows: entries.map(entry =>
			backlogToExportRow(entry.get({ plain: true }))
		)
	});
}

export async function getUserBacklog(request: Request, response: Response) {
	const query = request.locals.query as BacklogQuery;

	const user = request.locals.profileOwner as User;

	const currentUser = request.locals.user as RequestUser | undefined;
	const isSelf = currentUser?.id === user.id;

	const canViewPlatinums = await canView(currentUser?.id, user, "platinum");
	const visibleQuery = canViewPlatinums
		? query
		: { ...query, platinumed_only: undefined };

	const { rows, total } = isSelf
		? await backlogService.findBacklogByUserId(user.id, visibleQuery)
		: await backlogService.findPublicBacklogByUserId(user.id, visibleQuery);
	const backlogPlain = rows.map(backlog => backlog.get({ plain: true }));

	const gameIds = backlogPlain.map(entry => entry.gameId);
	const reviewByGameId =
		await reviewsService.findReviewContentByUserAndGameIds(
			user.id,
			gameIds
		);
	const moodTagsByGameId = await moodTagsService.findTagsForGames(
		user.id,
		gameIds
	);
	const latestProgressByBacklog = isSelf
		? await backlogProgressService.findLatestProgressForBacklogs(
				backlogPlain.map(e => e.id)
			)
		: new Map<string, { note: string; createdAt: Date }>();
	const coopMembersByBacklog =
		await coopRunsService.findMembersForManyBacklogs(
			backlogPlain.map(e => e.id)
		);
	const platinumByGameId = canViewPlatinums
		? await gamePlatinumService.findPlatinumsForGames(user.id, gameIds)
		: new Map<string, GamePlatinum>();

	const data = {
		backlog: backlogPlain.map(entry => {
			const platinum = platinumByGameId.get(entry.gameId);
			return isSelf
				? backlogSerializer(
						entry,
						reviewByGameId.get(entry.gameId),
						moodTagsByGameId.get(entry.gameId),
						latestProgressByBacklog.get(entry.id),
						coopMembersByBacklog.get(entry.id),
						platinum ? gamePlatinumSerializer(platinum) : null
					)
				: backlogPublicSerializer(
						entry,
						reviewByGameId.get(entry.gameId),
						moodTagsByGameId.get(entry.gameId),
						undefined,
						coopMembersByBacklog.get(entry.id),
						platinum ? gamePlatinumPublicSerializer(platinum) : null
					);
		}),
		total
	};
	return response.status(200).json({ data });
}

export async function patchBacklog(request: Request, response: Response) {
	const params = request.locals.params as BacklogIdParams;
	const updateBacklog = request.locals.body as UpdateBacklogDto;
	const user = request.locals.user as RequestUser;

	const {
		backlog: backlogEntry,
		queueRemoved,
		previousStatus
	} = await backlogService.updateBacklog(
		params.backlogId,
		user.id,
		updateBacklog
	);
	const backlogPlain = backlogEntry.get({ plain: true });

	if (updateBacklog.status && updateBacklog.status !== previousStatus) {
		activityService.record(
			user.id,
			`backlog_${updateBacklog.status}`,
			backlogEntry.gameId
		);
	}

	const data = {
		backlog: backlogSerializer(backlogPlain),
		queueRemoved
	};
	return response.status(200).json({ data });
}

export async function getCompilationPrompt(
	request: Request,
	response: Response
) {
	const params = request.locals.params as BacklogIdParams;
	const user = request.locals.user as RequestUser;

	const prompt = await backlogCompilationService.findCompilationPrompt(
		params.backlogId,
		user.id
	);

	const data = { prompt: compilationPromptSerializer(prompt) };
	return response.status(200).json({ data });
}

export async function postCompilationSummary(
	request: Request,
	response: Response
) {
	const params = request.locals.params as BacklogIdParams;
	const user = request.locals.user as RequestUser;

	const summary = await backlogCompilationService.createCompilationSummary(
		params.backlogId,
		user.id
	);

	const data = { backlog: backlogSerializer(summary.get({ plain: true })) };
	return response.status(201).json({ data });
}

export async function deleteBacklog(request: Request, response: Response) {
	const params = request.locals.params as BacklogIdParams;
	const user = request.locals.user as RequestUser;

	await backlogService.removeBacklog(params.backlogId, user.id);
	return response.sendStatus(204);
}

async function respondBulkUpdate(
	response: Response,
	user: RequestUser,
	body: BulkUpdateBacklogDto
) {
	const { statusChanged, ...result } = await backlogService.bulkUpdateBacklog(
		user.id,
		body.ids,
		body.changes
	);

	const newStatus = body.changes.status;
	if (newStatus) {
		activityService.recordManyForGames(
			user.id,
			`backlog_${newStatus}`,
			statusChanged.map(backlog => backlog.gameId)
		);
	}

	const data = { action: "update", ...result };
	return response.status(200).json({ data });
}

async function respondBulkDelete(
	response: Response,
	user: RequestUser,
	body: BulkDeleteBacklogDto
) {
	const result = await backlogService.bulkDeleteBacklog(user.id, body.ids);

	const data = { action: "delete", ...result };
	return response.status(200).json({ data });
}

export async function postBacklogBulk(request: Request, response: Response) {
	const query = request.locals.query as BacklogBulkQuery;
	const user = request.locals.user as RequestUser;

	if (query.action === "update")
		return respondBulkUpdate(
			response,
			user,
			request.locals.body as BulkUpdateBacklogDto
		);
	return respondBulkDelete(
		response,
		user,
		request.locals.body as BulkDeleteBacklogDto
	);
}
