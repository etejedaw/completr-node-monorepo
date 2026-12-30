import { FILE_TOO_LARGE_MESSAGE } from "../../../core/utils/library-import-error-message";

export const IMPORT_FILE_MAX_BYTES = 1024 * 1024;
export const IMPORT_FILE_ACCEPT = ".csv,text/csv,text/comma-separated-values";

const CSV_MIME_TYPES: ReadonlySet<string> = new Set([
	"text/csv",
	"text/comma-separated-values",
	"application/csv"
]);

export function importFileProblem(file: File): string | null {
	const isCsv =
		file.name.toLowerCase().endsWith(".csv") ||
		CSV_MIME_TYPES.has(file.type);
	if (!isCsv)
		return "That isn't a CSV file. Pick the .csv you downloaded with your Steam library.";
	if (file.size === 0)
		return "That file is empty. Export your library again and pick the new file.";
	if (file.size > IMPORT_FILE_MAX_BYTES) return FILE_TOO_LARGE_MESSAGE;
	return null;
}
