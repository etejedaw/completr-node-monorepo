import {
	EXTERNAL_DATA_THROTTLE_SUFFIXES,
	IGDB_AUTH_ERROR,
	IGDB_DISABLED
} from "../../games/games.constants";
import { type ExternalDataResult } from "../../games/games-external-data.interface";
import {
	FIRST_SERVER_ERROR_STATUS,
	MAX_CONSECUTIVE_TRANSIENT_FAILURES,
	TEMPORARY_FAILURE_SUFFIXES,
	WIKIDATA_PARSE_ERROR
} from "../jobs.constants";
import { type ExternalDataPause } from "../jobs.interface";

const CREDENTIAL_ERROR_CODES = [IGDB_AUTH_ERROR, IGDB_DISABLED];

function describeFailureDetail(result: ExternalDataResult) {
	const details = [
		...(result.httpStatus === undefined
			? []
			: [`HTTP ${result.httpStatus}`]),
		...(result.retryAfterSeconds === undefined
			? []
			: [`Retry-After ${result.retryAfterSeconds} s`])
	];
	return details.length > 0 ? ` (${details.join(", ")})` : "";
}

function isSourceWideFailure(errorCode: string) {
	return (
		CREDENTIAL_ERROR_CODES.includes(errorCode) ||
		EXTERNAL_DATA_THROTTLE_SUFFIXES.some(suffix =>
			errorCode.endsWith(suffix)
		) ||
		errorCode === WIKIDATA_PARSE_ERROR
	);
}

function isTemporaryFailure(errorCode: string, httpStatus?: number) {
	return (
		TEMPORARY_FAILURE_SUFFIXES.some(suffix => errorCode.endsWith(suffix)) &&
		(httpStatus === undefined || httpStatus >= FIRST_SERVER_ERROR_STATUS)
	);
}

export function findExternalDataPause(
	result: ExternalDataResult,
	errorCode: string,
	streak: number
): ExternalDataPause | null {
	if (isSourceWideFailure(errorCode))
		return {
			reason: `${errorCode}${describeFailureDetail(result)}`,
			isTemporary: false
		};
	if (streak >= MAX_CONSECUTIVE_TRANSIENT_FAILURES)
		return {
			reason: `${errorCode} (${MAX_CONSECUTIVE_TRANSIENT_FAILURES} failures in a row)`,
			isTemporary: isTemporaryFailure(errorCode, result.httpStatus)
		};
	return null;
}
