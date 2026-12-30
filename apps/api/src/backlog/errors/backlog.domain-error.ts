import { DomainError } from "../../common/errors/domain-error";

const MODULE_NAME = "Backlog Module";

export function backlogNotFound(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"BACKLOG_NOT_FOUND",
		"Backlog entry not found",
		context
	);
}

export function backlogValidation(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"BACKLOG_VALIDATION_ERROR",
		"Backlog validation failed",
		context
	);
}

export function backlogUniqueConstraint(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"BACKLOG_UNIQUE_CONSTRAINT",
		"Backlog entry already exists",
		context
	);
}

export function backlogCompilationContextInvalid(
	context?: Record<string, unknown>
) {
	return new DomainError(
		MODULE_NAME,
		"BACKLOG_COMPILATION_CONTEXT_INVALID",
		"Compilation context is invalid",
		context
	);
}

export function compilationSummaryNotAvailable(
	context?: Record<string, unknown>
) {
	return new DomainError(
		MODULE_NAME,
		"COMPILATION_SUMMARY_NOT_AVAILABLE",
		"This compilation cannot be marked as finished",
		context
	);
}

export function compilationSummaryLocked(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"COMPILATION_SUMMARY_LOCKED",
		"Compilation summaries only allow editing rating, notes and visibility",
		context
	);
}

export function backlogInternalError(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"BACKLOG_INTERNAL_ERROR",
		"Unexpected Backlog Service error",
		context
	);
}
