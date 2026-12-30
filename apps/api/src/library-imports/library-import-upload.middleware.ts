import express, {
	type NextFunction,
	type Request,
	type Response
} from "express";

import * as libraryImportsDomainError from "./errors/library-imports.domain-error";
import {
	LIBRARY_FILE_MAX_BYTES,
	LIBRARY_FILE_MEDIA_TYPE
} from "./library-imports.constants";

const FILE_TOO_LARGE_ERROR_TYPE = "entity.too.large";

const readFileBody = express.raw({
	type: LIBRARY_FILE_MEDIA_TYPE,
	limit: LIBRARY_FILE_MAX_BYTES
});

function toUploadError(error: unknown) {
	const { type } = error as { type?: unknown };
	return type === FILE_TOO_LARGE_ERROR_TYPE
		? libraryImportsDomainError.libraryImportFileTooLarge({ raw: error })
		: libraryImportsDomainError.libraryImportInvalidFile({ raw: error });
}

export function libraryImportUploadMiddleware(
	request: Request,
	response: Response,
	next: NextFunction
) {
	if (request.is(LIBRARY_FILE_MEDIA_TYPE) === false)
		throw libraryImportsDomainError.libraryImportInvalidFile();

	readFileBody(request, response, (error?: unknown) => {
		if (error) return next(toUploadError(error));
		const file: unknown = request.body;
		request.locals = {
			...request.locals,
			libraryFile: Buffer.isBuffer(file) ? file : Buffer.alloc(0)
		};
		return next();
	});
}
