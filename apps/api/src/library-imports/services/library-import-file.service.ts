import * as libraryImportsServiceError from "../errors/library-imports.service-error";
import {
	LIBRARY_FILE_ID_COLUMN,
	LIBRARY_FILE_MAX_ROWS,
	LIBRARY_FILE_TITLE_COLUMN
} from "../library-imports.constants";
import { type LibraryFileRow } from "../library-imports.interface";
import { buildLibraryFileRows } from "../utils/build-library-file-rows.util";
import { parseCsvRecords } from "../utils/parse-csv-records.util";

const NULL_CHARACTER = "\0";

function decodeFile(file: Buffer) {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(file);
	} catch (error) {
		throw libraryImportsServiceError.invalidFileError(error);
	}
}

export function readLibraryFile(file: Buffer): LibraryFileRow[] {
	const text = decodeFile(file);
	if (text.trim() === "") throw libraryImportsServiceError.emptyFileError();

	const records = text.includes(NULL_CHARACTER)
		? null
		: parseCsvRecords(text);
	const [header, ...games] = records ?? [];
	if (!header) throw libraryImportsServiceError.invalidFileError();

	const columns = header.map(column => column.trim().toLowerCase());
	const titleColumn = columns.indexOf(LIBRARY_FILE_TITLE_COLUMN);
	const idColumn = columns.indexOf(LIBRARY_FILE_ID_COLUMN);
	if (titleColumn === -1 || idColumn === -1)
		throw libraryImportsServiceError.invalidFileError();

	if (games.length === 0) throw libraryImportsServiceError.emptyFileError();
	if (games.length > LIBRARY_FILE_MAX_ROWS)
		throw libraryImportsServiceError.tooManyRowsError();
	return buildLibraryFileRows(games, titleColumn, idColumn);
}
