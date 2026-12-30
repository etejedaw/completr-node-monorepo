import { type Request } from "express";

import { buildHttpErrorMapper } from "../../common/errors/build-http-error-mapper";
import { type DomainError } from "../../common/errors/domain-error";
import { HttpError } from "../../common/errors/http-error";

const mapByCode = buildHttpErrorMapper({
	LIBRARY_IMPORT_NOT_FOUND: 404,
	LIBRARY_IMPORT_ROW_NOT_FOUND: 404,
	LIBRARY_IMPORT_ALREADY_ACTIVE: 409,
	LIBRARY_IMPORT_NOT_FINISHED: 409,
	LIBRARY_IMPORT_ALREADY_UNDONE: 409,
	LIBRARY_IMPORT_ROW_ALREADY_RESOLVED: 409,
	LIBRARY_IMPORT_INVALID_FILE: 400,
	LIBRARY_IMPORT_TYPE_MISMATCH: 400,
	LIBRARY_IMPORT_EMPTY_FILE: 400,
	LIBRARY_IMPORT_TOO_MANY_ROWS: 400,
	LIBRARY_IMPORT_FILE_TOO_LARGE: 413,
	LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED: 429,
	LIBRARY_IMPORT_RETRY_LIMIT_REACHED: 429
});

export function libraryImportsDomainToHttpMapper(
	error: DomainError,
	request: Request
): HttpError {
	const httpError = mapByCode(error, request);
	if (!error.retryAt) return httpError;
	return new HttpError({ ...httpError, retryAt: error.retryAt });
}
