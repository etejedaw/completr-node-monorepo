import { type Request } from "express";

import { type DomainError } from "../../common/errors/domain-error";
import { HttpError } from "../../common/errors/http-error";

export function backlogDomainToHttpMapper(
	error: DomainError,
	request: Request
): HttpError {
	const baseOptions = {
		type: error.code,
		title: error.message,
		instance: request.originalUrl,
		timestamp: new Date(),
		correlationId: request.locals?.correlationId as string,
		context: error.context
	};

	if (error.code === "BACKLOG_NOT_FOUND")
		return new HttpError({ ...baseOptions, status: 404 });

	if (error.code === "BACKLOG_VALIDATION_ERROR")
		return new HttpError({ ...baseOptions, status: 400 });

	if (error.code === "BACKLOG_UNIQUE_CONSTRAINT")
		return new HttpError({ ...baseOptions, status: 409 });

	if (error.code === "BACKLOG_COMPILATION_CONTEXT_INVALID")
		return new HttpError({ ...baseOptions, status: 400 });

	if (
		error.code === "COMPILATION_SUMMARY_NOT_AVAILABLE" ||
		error.code === "COMPILATION_SUMMARY_LOCKED"
	)
		return new HttpError({ ...baseOptions, status: 409 });

	return new HttpError({ ...baseOptions, status: 500 });
}
