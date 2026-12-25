import { EXTERNAL_DATA_SOURCES } from "../../games/games.constants";
import {
	EXTERNAL_DATA_SOURCE_LABELS,
	HLTB_ID_LOOKUP_LABEL
} from "../jobs.constants";
import {
	type ExternalDataJobReport,
	type ExternalDataSourceTally
} from "../jobs.interface";

function describeTally(label: string, tally: ExternalDataSourceTally) {
	return `${label} not found: ${tally.notFound}, ambiguous: ${tally.ambiguous}, no data: ${tally.noData}, failed: ${tally.failed}`;
}

function describeHltbIdLookupPause(report: ExternalDataJobReport) {
	return report.hltbIdLookupPausedReason === null
		? []
		: [
				`${HLTB_ID_LOOKUP_LABEL} paused: ${report.hltbIdLookupPausedReason}, HLTB skipped without ID: ${report.hltbSkippedWithoutId}`
			];
}

function describeSourcePauses(report: ExternalDataJobReport) {
	const pauses = EXTERNAL_DATA_SOURCES.flatMap(source => {
		const pause = report.pauses[source];
		return pause
			? [`${EXTERNAL_DATA_SOURCE_LABELS[source]} paused: ${pause.reason}`]
			: [];
	});
	return pauses.length > 0
		? [
				...pauses,
				`Skipped with their sources paused: ${report.skippedPaused}`
			]
		: [];
}

function describeIgdbUpdated(report: ExternalDataJobReport) {
	return report.igdb ? `, IGDB scores updated: ${report.igdb.updated}` : "";
}

export function describeExternalDataReport(report: ExternalDataJobReport) {
	return [
		`Candidates: ${report.candidates}, Processed: ${report.processed}, Metacritic scores updated: ${report.metacritic.updated}, HLTB durations updated: ${report.hltb.updated}${describeIgdbUpdated(report)}, Skipped complete: ${report.skippedComplete}, Skipped recently attempted: ${report.skippedRecentlyAttempted}`,
		describeTally("Metacritic", report.metacritic),
		describeTally("HLTB", report.hltb),
		...(report.igdb ? [describeTally("IGDB", report.igdb)] : []),
		...describeHltbIdLookupPause(report),
		...describeSourcePauses(report)
	].join(". ");
}
