import { HttpErrorResponse } from "@angular/common/http";

import {
	isOutdatedImport,
	isRejectedImportFile,
	libraryImportErrorMessage,
	libraryImportUploadErrorMessage
} from "./library-import-error-message";

const FALLBACK = "Something failed.";

function failure(status: number, type?: string) {
	return new HttpErrorResponse({ status, error: type ? { type } : null });
}

describe("libraryImportErrorMessage", () => {
	it.each([
		[409, "LIBRARY_IMPORT_ALREADY_ACTIVE"],
		[409, "LIBRARY_IMPORT_NOT_FINISHED"],
		[409, "LIBRARY_IMPORT_ALREADY_UNDONE"],
		[409, "LIBRARY_IMPORT_ROW_ALREADY_RESOLVED"],
		[400, "LIBRARY_IMPORT_INVALID_FILE"],
		[400, "LIBRARY_IMPORT_EMPTY_FILE"],
		[400, "LIBRARY_IMPORT_TOO_MANY_ROWS"],
		[413, "LIBRARY_IMPORT_FILE_TOO_LARGE"],
		[404, "LIBRARY_IMPORT_NOT_FOUND"],
		[404, "LIBRARY_IMPORT_ROW_NOT_FOUND"]
	])("has its own text for %i %s", (status, type) => {
		const message = libraryImportErrorMessage(
			failure(status, type),
			FALLBACK
		);

		expect(message).toBeTruthy();
		expect(message).not.toBe(FALLBACK);
	});

	it("explains a rate limit and a 413 that a proxy answered without a type", () => {
		expect(libraryImportErrorMessage(failure(429), FALLBACK)).toContain(
			"Wait a few minutes"
		);
		expect(libraryImportErrorMessage(failure(413), FALLBACK)).toContain(
			"1 MB"
		);
		expect(isRejectedImportFile(failure(413))).toBe(true);
	});

	it("names the daily maximum only when an upload is rate limited", () => {
		expect(libraryImportUploadErrorMessage(failure(429), FALLBACK)).toBe(
			"You've reached the maximum of 5 imports a day. Try again tomorrow."
		);
		expect(
			libraryImportUploadErrorMessage(
				failure(400, "LIBRARY_IMPORT_EMPTY_FILE"),
				FALLBACK
			)
		).toContain("no games in it");
		expect(libraryImportUploadErrorMessage(failure(500), FALLBACK)).toBe(
			FALLBACK
		);
	});

	it("stays quiet when the interceptor already explained the plan limit", () => {
		expect(
			libraryImportErrorMessage(
				failure(402, "GAME_SHELF_LIMIT_REACHED"),
				FALLBACK
			)
		).toBeNull();
	});

	it("uses the fallback for unknown conflicts, server errors and lost connections", () => {
		for (const error of [
			failure(409, "toString"),
			failure(500),
			failure(0)
		])
			expect(libraryImportErrorMessage(error, FALLBACK)).toBe(FALLBACK);
	});

	it("tells stale imports apart from bad files", () => {
		expect(
			isOutdatedImport(failure(409, "LIBRARY_IMPORT_ALREADY_UNDONE"))
		).toBe(true);
		expect(
			isOutdatedImport(failure(400, "LIBRARY_IMPORT_INVALID_FILE"))
		).toBe(false);
	});
});
