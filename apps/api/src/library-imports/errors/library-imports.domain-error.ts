import { DomainError } from "../../common/errors/domain-error";

const MODULE_NAME = "Library Import Module";

export function libraryImportNotFound(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_NOT_FOUND",
		"Library import not found",
		context
	);
}

export function libraryImportRowNotFound(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_ROW_NOT_FOUND",
		"Library import row not found",
		context
	);
}

export function libraryImportAlreadyActive(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_ALREADY_ACTIVE",
		"Another library import is still in progress",
		context
	);
}

export function libraryImportNotFinished(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_NOT_FINISHED",
		"The library import has not finished yet",
		context
	);
}

export function libraryImportAlreadyUndone(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_ALREADY_UNDONE",
		"The library import has already been undone",
		context
	);
}

export function libraryImportRowAlreadyResolved(
	context?: Record<string, unknown>
) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_ROW_ALREADY_RESOLVED",
		"This row does not need a game anymore",
		context
	);
}

export function libraryImportInvalidFile(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_INVALID_FILE",
		"The file is not a valid Steam CSV",
		context
	);
}

export function libraryImportTypeMismatch(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_TYPE_MISMATCH",
		"The file does not match the chosen import type",
		context
	);
}

export function libraryImportEmptyFile(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_EMPTY_FILE",
		"The file has no games",
		context
	);
}

export function libraryImportTooManyRows(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_TOO_MANY_ROWS",
		"The file has too many rows",
		context
	);
}

export function libraryImportFileTooLarge(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_FILE_TOO_LARGE",
		"The file is too large",
		context
	);
}

export function libraryImportUploadLimit(
	context?: Record<string, unknown>,
	retryAt?: string
) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED",
		"Too many library imports in the last 24 hours",
		context,
		undefined,
		retryAt
	);
}

export function libraryImportRetryLimit(
	context?: Record<string, unknown>,
	retryAt?: string
) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_RETRY_LIMIT_REACHED",
		"Too many library import retries in the last 24 hours",
		context,
		undefined,
		retryAt
	);
}

export function libraryImportInternalError(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"LIBRARY_IMPORT_INTERNAL_ERROR",
		"Unexpected Library Imports Service error",
		context
	);
}
