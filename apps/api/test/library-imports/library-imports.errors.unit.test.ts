import assert from "node:assert/strict";
import { it } from "node:test";

import { ServiceError } from "../../src/common/errors/service-error";
import { libraryImportsDomainToHttpMapper } from "../../src/library-imports/errors/library-imports.domain-to-http.mapper";
import { libraryImportsErrorDomainNormalizer } from "../../src/library-imports/errors/library-imports.error-domain.normalizer";
import { libraryImportsServiceToDomainMapper } from "../../src/library-imports/errors/library-imports.service-to-domain.mapper";
import {
	describeDomainToHttpMapper,
	describeModuleErrors
} from "../unit-helpers/error-layers";
import { fakeRequest } from "../unit-helpers/http-fakes";

const MODULE = "Library Import Module";
const SERVICE = "Library Imports Service";

describeModuleErrors({
	name: "Library imports",
	service: SERVICE,
	mapper: libraryImportsServiceToDomainMapper,
	normalizer: libraryImportsErrorDomainNormalizer,
	cases: [
		{
			serviceCode: "LIBRARY_IMPORT_NOT_FOUND",
			module: MODULE,
			code: "LIBRARY_IMPORT_NOT_FOUND",
			message: "Library import not found"
		},
		{
			serviceCode: "LIBRARY_IMPORT_ROW_NOT_FOUND",
			module: MODULE,
			code: "LIBRARY_IMPORT_ROW_NOT_FOUND",
			message: "Library import row not found"
		},
		{
			serviceCode: "LIBRARY_IMPORT_ALREADY_ACTIVE",
			module: MODULE,
			code: "LIBRARY_IMPORT_ALREADY_ACTIVE",
			message: "Another library import is still in progress"
		},
		{
			serviceCode: "LIBRARY_IMPORT_NOT_FINISHED",
			module: MODULE,
			code: "LIBRARY_IMPORT_NOT_FINISHED",
			message: "The library import has not finished yet"
		},
		{
			serviceCode: "LIBRARY_IMPORT_ALREADY_UNDONE",
			module: MODULE,
			code: "LIBRARY_IMPORT_ALREADY_UNDONE",
			message: "The library import has already been undone"
		},
		{
			serviceCode: "LIBRARY_IMPORT_ROW_ALREADY_RESOLVED",
			module: MODULE,
			code: "LIBRARY_IMPORT_ROW_ALREADY_RESOLVED",
			message: "This row does not need a game anymore"
		},
		{
			serviceCode: "LIBRARY_IMPORT_INVALID_FILE",
			module: MODULE,
			code: "LIBRARY_IMPORT_INVALID_FILE",
			message: "The file is not a valid Steam CSV"
		},
		{
			serviceCode: "LIBRARY_IMPORT_TYPE_MISMATCH",
			module: MODULE,
			code: "LIBRARY_IMPORT_TYPE_MISMATCH",
			message: "The file does not match the chosen import type"
		},
		{
			serviceCode: "LIBRARY_IMPORT_EMPTY_FILE",
			module: MODULE,
			code: "LIBRARY_IMPORT_EMPTY_FILE",
			message: "The file has no games"
		},
		{
			serviceCode: "LIBRARY_IMPORT_TOO_MANY_ROWS",
			module: MODULE,
			code: "LIBRARY_IMPORT_TOO_MANY_ROWS",
			message: "The file has too many rows"
		},
		{
			serviceCode: "LIBRARY_IMPORT_FILE_TOO_LARGE",
			module: MODULE,
			code: "LIBRARY_IMPORT_FILE_TOO_LARGE",
			message: "The file is too large"
		},
		{
			serviceCode: "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED",
			module: MODULE,
			code: "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED",
			message: "Too many library imports in the last 24 hours"
		},
		{
			serviceCode: "LIBRARY_IMPORT_RETRY_LIMIT_REACHED",
			module: MODULE,
			code: "LIBRARY_IMPORT_RETRY_LIMIT_REACHED",
			message: "Too many library import retries in the last 24 hours"
		}
	],
	fallback: {
		module: MODULE,
		code: "LIBRARY_IMPORT_INTERNAL_ERROR",
		message: "Unexpected Library Imports Service error"
	}
});

describeDomainToHttpMapper({
	name: "Library imports",
	mapper: libraryImportsDomainToHttpMapper,
	cases: [
		{ code: "LIBRARY_IMPORT_NOT_FOUND", status: 404 },
		{ code: "LIBRARY_IMPORT_ROW_NOT_FOUND", status: 404 },
		{ code: "LIBRARY_IMPORT_ALREADY_ACTIVE", status: 409 },
		{ code: "LIBRARY_IMPORT_NOT_FINISHED", status: 409 },
		{ code: "LIBRARY_IMPORT_ALREADY_UNDONE", status: 409 },
		{ code: "LIBRARY_IMPORT_ROW_ALREADY_RESOLVED", status: 409 },
		{ code: "LIBRARY_IMPORT_INVALID_FILE", status: 400 },
		{ code: "LIBRARY_IMPORT_TYPE_MISMATCH", status: 400 },
		{ code: "LIBRARY_IMPORT_EMPTY_FILE", status: 400 },
		{ code: "LIBRARY_IMPORT_TOO_MANY_ROWS", status: 400 },
		{ code: "LIBRARY_IMPORT_FILE_TOO_LARGE", status: 413 },
		{ code: "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED", status: 429 },
		{ code: "LIBRARY_IMPORT_RETRY_LIMIT_REACHED", status: 429 }
	]
});

for (const code of [
	"LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED",
	"LIBRARY_IMPORT_RETRY_LIMIT_REACHED"
])
	void it(`tells in ${code} when it is possible again`, () => {
		const retryAt = "2026-12-31T10:00:00.000Z";
		const domainError = libraryImportsServiceToDomainMapper(
			new ServiceError(code, {
				service: SERVICE,
				raw: undefined,
				retryAt
			}),
			"corr"
		);
		const httpError = libraryImportsDomainToHttpMapper(
			domainError,
			fakeRequest()
		);

		assert.equal(httpError.status, 429);
		assert.equal(httpError.retryAt, retryAt);
		assert.equal(httpError.title, domainError.message);
	});
