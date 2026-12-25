import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { externalDataAttemptStatus } from "../../../src/games/utils/external-data-attempt-status.util";

function attemptStatusOf(errorCode: string | null) {
	return externalDataAttemptStatus({
		source: "metacritic",
		status: "failed",
		errorCode
	});
}

void describe("externalDataAttemptStatus", () => {
	for (const errorCode of [
		"METACRITIC_PARSE_ERROR",
		"HLTB_PARSE_ERROR",
		"IGDB_PARSE_ERROR",
		"METACRITIC_TIMEOUT",
		"METACRITIC_REQUEST_ERROR",
		null
	]) {
		void it(`records ${String(errorCode)} as an attempt of the game`, () => {
			assert.equal(attemptStatusOf(errorCode), "failed");
		});
	}

	for (const errorCode of [
		"METACRITIC_RATE_LIMITED",
		"METACRITIC_BLOCKED",
		"IGDB_AUTH_ERROR",
		"IGDB_DISABLED",
		"HLTB_ID_LOOKUP_PAUSED",
		"EXTERNAL_DATA_DEADLINE_EXCEEDED",
		"SOURCE_UNAVAILABLE",
		"WIKIDATA_PARSE_ERROR",
		"WIKIDATA_TIMEOUT"
	]) {
		void it(`does not blame the game for ${errorCode}`, () => {
			assert.equal(attemptStatusOf(errorCode), null);
		});
	}
});
