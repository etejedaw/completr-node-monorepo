import { ServiceError } from "../../common/errors/service-error";

const BASE_OPTIONS = { service: "Library Imports Service" };

export function notFoundError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_NOT_FOUND", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function rowNotFoundError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_ROW_NOT_FOUND", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function alreadyActiveError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_ALREADY_ACTIVE", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function notFinishedError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_NOT_FINISHED", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function alreadyUndoneError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_ALREADY_UNDONE", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function rowAlreadyResolvedError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_ROW_ALREADY_RESOLVED", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function invalidFileError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_INVALID_FILE", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function typeMismatchError() {
	return new ServiceError("LIBRARY_IMPORT_TYPE_MISMATCH", {
		...BASE_OPTIONS,
		raw: undefined
	});
}

export function emptyFileError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_EMPTY_FILE", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function tooManyRowsError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_TOO_MANY_ROWS", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function fileTooLargeError(rawError?: unknown) {
	return new ServiceError("LIBRARY_IMPORT_FILE_TOO_LARGE", {
		...BASE_OPTIONS,
		raw: rawError
	});
}

export function uploadLimitError(rawError: unknown, retryAt?: string) {
	return new ServiceError("LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED", {
		...BASE_OPTIONS,
		raw: rawError,
		retryAt
	});
}

export function retryLimitError(rawError: unknown, retryAt?: string) {
	return new ServiceError("LIBRARY_IMPORT_RETRY_LIMIT_REACHED", {
		...BASE_OPTIONS,
		raw: rawError,
		retryAt
	});
}

export function platformMissingError() {
	return new ServiceError("LIBRARY_IMPORT_PLATFORM_MISSING", {
		...BASE_OPTIONS,
		raw: undefined
	});
}

export function ownerInactiveError() {
	return new ServiceError("LIBRARY_IMPORT_OWNER_INACTIVE", {
		...BASE_OPTIONS,
		raw: undefined
	});
}
