import { HttpErrorResponse } from "@angular/common/http";

import { problemType } from "./problem-details";
import { isToastedByErrorInterceptor } from "./toasted-error-statuses";

const CONFLICT_STATUS = 409;
const NOT_FOUND_STATUS = 404;
const PAYLOAD_TOO_LARGE_STATUS = 413;
const RATE_LIMIT_STATUS = 429;

export const FILE_TOO_LARGE_MESSAGE =
	"That file is larger than 1 MB. A Steam export is much smaller, so check you picked the right one.";

const DAILY_UPLOAD_LIMIT_MESSAGE =
	"You've reached the maximum of 5 imports a day. Try again tomorrow.";

const LIBRARY_IMPORT_ERROR_MESSAGES: Readonly<Record<string, string>> = {
	LIBRARY_IMPORT_ALREADY_ACTIVE:
		"You already have an import running. Wait until it finishes and try again.",
	LIBRARY_IMPORT_NOT_FINISHED:
		"This import is still running. Wait until it finishes and try again.",
	LIBRARY_IMPORT_ALREADY_UNDONE: "This import was already undone.",
	LIBRARY_IMPORT_ROW_ALREADY_RESOLVED:
		"This game was already sorted out, maybe in another tab.",
	LIBRARY_IMPORT_INVALID_FILE:
		"We couldn't read that file. Upload the CSV exactly as you downloaded it, with its game and id columns.",
	LIBRARY_IMPORT_TYPE_MISMATCH:
		"That file doesn't match what you picked above. Switch between Library and Wishlist, then import it.",
	LIBRARY_IMPORT_EMPTY_FILE:
		"That file has no games in it. Export it again and check it isn't empty.",
	LIBRARY_IMPORT_TOO_MANY_ROWS:
		"That file has more than 5,000 games, the most we can import at once. Split it into smaller files.",
	LIBRARY_IMPORT_FILE_TOO_LARGE: FILE_TOO_LARGE_MESSAGE,
	LIBRARY_IMPORT_NOT_FOUND: "This import no longer exists.",
	LIBRARY_IMPORT_ROW_NOT_FOUND: "This game is no longer part of the import.",
	LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED: DAILY_UPLOAD_LIMIT_MESSAGE,
	LIBRARY_IMPORT_RETRY_LIMIT_REACHED:
		"You've reached the maximum of 5 retries a day. Try again tomorrow.",
	GAME_NOT_FOUND: "That game is no longer available. Pick another one."
};

const INVALID_IMPORT_ID_TYPE = "COMMON_SCHEMA_INVALID";

const REJECTED_FILE_TYPES: ReadonlySet<string> = new Set([
	"LIBRARY_IMPORT_INVALID_FILE",
	"LIBRARY_IMPORT_EMPTY_FILE",
	"LIBRARY_IMPORT_TOO_MANY_ROWS",
	"LIBRARY_IMPORT_FILE_TOO_LARGE"
]);

const OUTDATED_IMPORT_TYPES: ReadonlySet<string> = new Set([
	"LIBRARY_IMPORT_ALREADY_ACTIVE",
	"LIBRARY_IMPORT_NOT_FINISHED",
	"LIBRARY_IMPORT_ALREADY_UNDONE",
	"LIBRARY_IMPORT_ROW_ALREADY_RESOLVED",
	"LIBRARY_IMPORT_NOT_FOUND",
	"LIBRARY_IMPORT_ROW_NOT_FOUND"
]);

export function libraryImportErrorMessage(
	error: unknown,
	fallback: string
): string | null {
	if (!(error instanceof HttpErrorResponse)) return fallback;
	const type = problemType(error);
	if (type !== null && Object.hasOwn(LIBRARY_IMPORT_ERROR_MESSAGES, type))
		return LIBRARY_IMPORT_ERROR_MESSAGES[type];
	if (error.status === PAYLOAD_TOO_LARGE_STATUS)
		return FILE_TOO_LARGE_MESSAGE;
	if (error.status === RATE_LIMIT_STATUS)
		return "You've tried this too many times in a row. Wait a few minutes and try again.";
	if (error.status === CONFLICT_STATUS) return fallback;
	return isToastedByErrorInterceptor(error.status) ? null : fallback;
}

export function isRejectedImportFile(error: unknown): boolean {
	return (
		REJECTED_FILE_TYPES.has(problemType(error) ?? "") ||
		(error instanceof HttpErrorResponse &&
			error.status === PAYLOAD_TOO_LARGE_STATUS)
	);
}

export function isOutdatedImport(error: unknown): boolean {
	return OUTDATED_IMPORT_TYPES.has(problemType(error) ?? "");
}

export function isMissingImport(error: unknown): boolean {
	return (
		(error instanceof HttpErrorResponse &&
			error.status === NOT_FOUND_STATUS) ||
		problemType(error) === INVALID_IMPORT_ID_TYPE
	);
}

export function isImportAlreadyActive(error: unknown): boolean {
	return problemType(error) === "LIBRARY_IMPORT_ALREADY_ACTIVE";
}
