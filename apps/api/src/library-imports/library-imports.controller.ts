import { type Request, type Response } from "express";

import { libraryImportUploadLimiter } from "../common/config/rate-limiter.config";
import { type RequestUser } from "../common/interfaces/request-user.interface";
import { type ExportFormat } from "../common/types/export-format.types";
import { sendExport } from "../common/utils/send-export.util";
import * as gameShelfService from "../game-shelf/game-shelf.service";
import * as gamesDomainError from "../games/errors/games.domain-error";
import * as gamesService from "../games/games.service";
import * as wishlistService from "../wishlist/wishlist.service";
import { type ResolveLibraryImportRowDto } from "./dtos/resolve-library-import-row.dto";
import * as libraryImportsServiceError from "./errors/library-imports.service-error";
import {
	LIBRARY_IMPORT_EXPORT_COLUMNS,
	libraryImportRowToExportRow
} from "./library-imports.export-row.mapper";
import {
	libraryImportGameSerializer,
	libraryImportRowSerializer,
	libraryImportSerializer,
	libraryImportSuggestionSerializer
} from "./library-imports.serializer";
import { type LibraryImportIdParam } from "./schemas/library-import-id-params.schema";
import { type LibraryImportRowParams } from "./schemas/library-import-row-params.schema";
import { type LibraryImportRowsQuery } from "./schemas/library-import-rows-query.schema";
import { type LibraryImportsQuery } from "./schemas/library-imports-query.schema";
import { type UploadLibraryImportQuery } from "./schemas/upload-library-import-query.schema";
import { readLibraryFile } from "./services/library-import-file.service";
import { wakeLibraryImportQueue } from "./services/library-import-queue.service";
import {
	refundQuota,
	reserveQuota
} from "./services/library-import-quota.service";
import * as libraryImportsService from "./services/library-imports.service";

export async function postLibraryImport(request: Request, response: Response) {
	const user = request.locals.user as RequestUser;
	const query = request.locals.query as UploadLibraryImportQuery;
	const rows = readLibraryFile(
		request.locals.libraryFile as Buffer,
		query.type
	);

	const reservation = await reserveQuota(
		libraryImportUploadLimiter,
		user,
		libraryImportsServiceError.uploadLimitError
	);
	try {
		const overview = await libraryImportsService.createLibraryImport({
			user,
			type: query.type,
			rows,
			isPublic: query.is_public
		});
		wakeLibraryImportQueue();

		const data = { import: libraryImportSerializer(overview) };
		return response.status(201).json({ data });
	} catch (error) {
		await refundQuota(libraryImportUploadLimiter, reservation);
		throw error;
	}
}

export async function getLibraryImports(request: Request, response: Response) {
	const user = request.locals.user as RequestUser;
	const query = request.locals.query as LibraryImportsQuery;

	const { overviews, total } = await libraryImportsService.findLibraryImports(
		user.id,
		query
	);

	const data = { imports: overviews.map(libraryImportSerializer), total };
	return response.status(200).json({ data });
}

export async function getLibraryImport(request: Request, response: Response) {
	const user = request.locals.user as RequestUser;
	const { importId } = request.locals.params as LibraryImportIdParam;

	const overview = await libraryImportsService.findLibraryImport(
		user.id,
		importId
	);

	const data = { import: libraryImportSerializer(overview) };
	return response.status(200).json({ data });
}

export async function getLatestLibraryImport(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;

	const [latest, shelf, wishlist] = await Promise.all([
		libraryImportsService.findLatestLibraryImport(user.id),
		gameShelfService.findShelfUsage(user),
		wishlistService.findWishlistUsage(user)
	]);

	const data = {
		import: latest ? libraryImportSerializer(latest) : null,
		shelf,
		wishlist
	};
	return response.status(200).json({ data });
}

export async function getLibraryImportRows(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId } = request.locals.params as LibraryImportIdParam;
	const query = request.locals.query as LibraryImportRowsQuery;

	const { rows, total } = await libraryImportsService.findLibraryImportRows(
		user.id,
		importId,
		query
	);

	const data = {
		rows: rows.map(row =>
			libraryImportRowSerializer(row.get({ plain: true }))
		),
		total
	};
	return response.status(200).json({ data });
}

export async function getLibraryImportRowsExport(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId } = request.locals.params as LibraryImportIdParam;
	const format = request.locals.exportFormat as ExportFormat;

	const rows = await libraryImportsService.findLibraryImportRowsForExport(
		user.id,
		importId
	);

	return sendExport(response, {
		resource: "library-import",
		format,
		columns: LIBRARY_IMPORT_EXPORT_COLUMNS,
		rows: rows.map(row =>
			libraryImportRowToExportRow(row.get({ plain: true }))
		)
	});
}

export async function postLibraryImportRetry(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId } = request.locals.params as LibraryImportIdParam;

	const overview = await libraryImportsService.retryLibraryImport(
		user,
		importId
	);
	wakeLibraryImportQueue();

	const data = { import: libraryImportSerializer(overview) };
	return response.status(202).json({ data });
}

export async function getLibraryImportRowCandidates(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId, rowId } = request.locals.params as LibraryImportRowParams;

	const games = await libraryImportsService.findRowCandidates(
		user.id,
		importId,
		rowId
	);

	const data = { games: games.map(libraryImportGameSerializer) };
	return response.status(200).json({ data });
}

export async function postLibraryImportRowResolve(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId, rowId } = request.locals.params as LibraryImportRowParams;
	const { gameId } = request.locals.body as ResolveLibraryImportRowDto;

	if (!(await gamesService.existsActiveGameById(gameId)))
		throw gamesDomainError.gameNotFound();

	const resolved = await libraryImportsService.resolveLibraryImportRow(
		user,
		importId,
		rowId,
		gameId
	);

	const data = {
		row: libraryImportRowSerializer(resolved.row.get({ plain: true })),
		import: libraryImportSerializer(resolved)
	};
	return response.status(200).json({ data });
}

export async function postLibraryImportUndo(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId } = request.locals.params as LibraryImportIdParam;

	const undone = await libraryImportsService.undoLibraryImport(
		user.id,
		importId
	);

	const data = {
		removed: undone.removed,
		kept: undone.kept,
		import: libraryImportSerializer(undone)
	};
	return response.status(200).json({ data });
}

export async function getLibraryImportSuggestions(
	request: Request,
	response: Response
) {
	const user = request.locals.user as RequestUser;
	const { importId } = request.locals.params as LibraryImportIdParam;

	const suggestions =
		await libraryImportsService.findLibraryImportSuggestions(
			user.id,
			importId
		);

	const data = { games: suggestions.map(libraryImportSuggestionSerializer) };
	return response.status(200).json({ data });
}
