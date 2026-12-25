import {
	type ExternalDataJobReport,
	type ExternalDataSourceTally
} from "../jobs.interface";

function emptyTally(): ExternalDataSourceTally {
	return { updated: 0, notFound: 0, ambiguous: 0, noData: 0, failed: 0 };
}

export function createExternalDataReport(
	isIgdbTracked: boolean
): ExternalDataJobReport {
	return {
		candidates: 0,
		processed: 0,
		skippedComplete: 0,
		skippedRecentlyAttempted: 0,
		metacritic: emptyTally(),
		hltb: emptyTally(),
		igdb: isIgdbTracked ? emptyTally() : null,
		hltbIdLookupPausedReason: null,
		hltbSkippedWithoutId: 0,
		pauses: {},
		skippedPaused: 0
	};
}
