import { type DomainError } from "../../common/errors/domain-error";
import { ServiceError } from "../../common/errors/service-error";
import * as backlogDomainError from "./backlog.domain-error";

export function backlogServiceToDomainMapper(
	error: unknown,
	correlationId: string
): DomainError {
	if (!(error instanceof ServiceError)) throw error;

	const context = { ...error.serviceError, correlationId };

	if (error.code === "BACKLOG_NOT_FOUND")
		return backlogDomainError.backlogNotFound(context);

	if (error.code === "BACKLOG_VALIDATION_ERROR")
		return backlogDomainError.backlogValidation(context);

	if (error.code === "BACKLOG_UNIQUE_CONSTRAINT")
		return backlogDomainError.backlogUniqueConstraint(context);

	if (error.code === "BACKLOG_COMPILATION_CONTEXT_INVALID")
		return backlogDomainError.backlogCompilationContextInvalid(context);

	if (error.code === "COMPILATION_SUMMARY_NOT_AVAILABLE")
		return backlogDomainError.compilationSummaryNotAvailable(context);

	if (error.code === "COMPILATION_SUMMARY_LOCKED")
		return backlogDomainError.compilationSummaryLocked(context);

	return backlogDomainError.backlogInternalError(context);
}
