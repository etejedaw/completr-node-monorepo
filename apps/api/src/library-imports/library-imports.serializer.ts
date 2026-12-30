import { type Game } from "../games/game.model";
import { type LibraryImportRow } from "./library-import-row.model";
import {
	type LibraryImportOverview,
	type RankedLibraryGame
} from "./library-imports.interface";

export function libraryImportSerializer({
	libraryImport,
	counts
}: LibraryImportOverview) {
	return {
		id: libraryImport.id,
		type: libraryImport.type,
		status: libraryImport.status,
		isPublic: libraryImport.isPublic,
		totalRows: libraryImport.totalRows,
		processedRows: libraryImport.totalRows - counts.pending,
		counts,
		hasNewCatalogGames: libraryImport.hasNewCatalogGames,
		createdAt: libraryImport.createdAt,
		completedAt: libraryImport.completedAt ?? null
	};
}

function gameReferenceSerializer(game: Game) {
	return {
		id: game.id,
		code: game.code,
		title: game.title,
		coverUrl: game.coverUrl ?? null,
		backgroundUrl: game.backgroundUrl ?? null
	};
}

export function libraryImportGameSerializer(game: Game) {
	return {
		...gameReferenceSerializer(game),
		releaseAt: game.releaseAt ?? null
	};
}

export function libraryImportSuggestionSerializer({
	game,
	ratio
}: RankedLibraryGame) {
	return { ...libraryImportGameSerializer(game), ratio };
}

export function libraryImportRowSerializer(row: LibraryImportRow) {
	return {
		id: row.id,
		position: row.position,
		title: row.title,
		steamId: row.steamId,
		result: row.result,
		reason: row.reason,
		game: row.Game ? gameReferenceSerializer(row.Game) : null
	};
}
