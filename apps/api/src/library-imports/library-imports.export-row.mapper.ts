import { type ExportRow } from "../common/types/export-row.types";
import { type LibraryImportRow } from "./library-import-row.model";

export const LIBRARY_IMPORT_EXPORT_COLUMNS = [
	"position",
	"title",
	"steamId",
	"result",
	"reason",
	"gameTitle"
] as const;

type LibraryImportExportRow = ExportRow<
	(typeof LIBRARY_IMPORT_EXPORT_COLUMNS)[number]
>;

export function libraryImportRowToExportRow(
	row: LibraryImportRow
): LibraryImportExportRow {
	return {
		position: row.position,
		title: row.title,
		steamId: row.steamId,
		result: row.result,
		reason: row.reason,
		gameTitle: row.Game?.title ?? null
	};
}
