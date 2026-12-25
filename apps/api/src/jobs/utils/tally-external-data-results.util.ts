import {
	EXTERNAL_DATA_UNRECORDED_FAILURE_PREFIX,
	HLTB_ID_LOOKUP_PAUSED
} from "../../games/games.constants";
import { type ExternalDataResult } from "../../games/games-external-data.interface";
import {
	EXTERNAL_DATA_SOURCE_LABELS,
	HLTB_ID_LOOKUP_LABEL,
	TALLY_KEY_BY_STATUS
} from "../jobs.constants";
import {
	type ExternalDataFailureStreaks,
	type ExternalDataJobReport,
	type ExternalDataPauseNotice
} from "../jobs.interface";
import { findExternalDataPause } from "./find-external-data-pause.util";

export function tallyExternalDataResults(
	report: ExternalDataJobReport,
	results: ExternalDataResult[],
	streaks: ExternalDataFailureStreaks
): ExternalDataPauseNotice[] {
	const newPauses: ExternalDataPauseNotice[] = [];
	for (const result of results) {
		const { source, status } = result;
		if (result.errorCode === HLTB_ID_LOOKUP_PAUSED) {
			report.hltbSkippedWithoutId++;
			continue;
		}

		const tally = report[source];
		if (tally) tally[TALLY_KEY_BY_STATUS[status]]++;
		if (status !== "failed") {
			streaks[source] = 0;
			if (source === "hltb") streaks.wikidata = 0;
			continue;
		}

		const errorCode = result.errorCode ?? "UNKNOWN_ERROR";
		const isHltbIdLookupFailure = errorCode.startsWith(
			EXTERNAL_DATA_UNRECORDED_FAILURE_PREFIX
		);
		const streakKey = isHltbIdLookupFailure ? "wikidata" : source;
		streaks[streakKey]++;
		const pause = findExternalDataPause(
			result,
			errorCode,
			streaks[streakKey]
		);
		if (!pause) continue;

		if (isHltbIdLookupFailure)
			report.hltbIdLookupPausedReason = pause.reason;
		else report.pauses[source] = pause;
		newPauses.push({
			label: isHltbIdLookupFailure
				? HLTB_ID_LOOKUP_LABEL
				: EXTERNAL_DATA_SOURCE_LABELS[source],
			reason: pause.reason
		});
	}
	return newPauses;
}
