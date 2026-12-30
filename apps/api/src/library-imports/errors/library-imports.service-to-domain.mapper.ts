import { type DomainError } from "../../common/errors/domain-error";
import { ServiceError } from "../../common/errors/service-error";
import * as libraryImportsDomainError from "./library-imports.domain-error";

export function libraryImportsServiceToDomainMapper(
	error: unknown,
	correlationId: string
): DomainError {
	if (!(error instanceof ServiceError)) throw error;

	const context = { ...error.serviceError, correlationId };

	if (error.code === "LIBRARY_IMPORT_NOT_FOUND")
		return libraryImportsDomainError.libraryImportNotFound(context);

	if (error.code === "LIBRARY_IMPORT_ROW_NOT_FOUND")
		return libraryImportsDomainError.libraryImportRowNotFound(context);

	if (error.code === "LIBRARY_IMPORT_ALREADY_ACTIVE")
		return libraryImportsDomainError.libraryImportAlreadyActive(context);

	if (error.code === "LIBRARY_IMPORT_NOT_FINISHED")
		return libraryImportsDomainError.libraryImportNotFinished(context);

	if (error.code === "LIBRARY_IMPORT_ALREADY_UNDONE")
		return libraryImportsDomainError.libraryImportAlreadyUndone(context);

	if (error.code === "LIBRARY_IMPORT_ROW_ALREADY_RESOLVED")
		return libraryImportsDomainError.libraryImportRowAlreadyResolved(
			context
		);

	if (error.code === "LIBRARY_IMPORT_INVALID_FILE")
		return libraryImportsDomainError.libraryImportInvalidFile(context);

	if (error.code === "LIBRARY_IMPORT_TYPE_MISMATCH")
		return libraryImportsDomainError.libraryImportTypeMismatch(context);

	if (error.code === "LIBRARY_IMPORT_EMPTY_FILE")
		return libraryImportsDomainError.libraryImportEmptyFile(context);

	if (error.code === "LIBRARY_IMPORT_TOO_MANY_ROWS")
		return libraryImportsDomainError.libraryImportTooManyRows(context);

	if (error.code === "LIBRARY_IMPORT_FILE_TOO_LARGE")
		return libraryImportsDomainError.libraryImportFileTooLarge(context);

	if (error.code === "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED")
		return libraryImportsDomainError.libraryImportUploadLimit(
			context,
			error.serviceError.retryAt
		);

	if (error.code === "LIBRARY_IMPORT_RETRY_LIMIT_REACHED")
		return libraryImportsDomainError.libraryImportRetryLimit(
			context,
			error.serviceError.retryAt
		);

	return libraryImportsDomainError.libraryImportInternalError(context);
}
