import {
	EXTERNAL_ID_LOOKUP_SOURCES,
	type ExternalIdLookupSource
} from "../../games/games.constants";
import { type ExternalIdsReport } from "../../games/games-external-data.interface";
import { EXTERNAL_ID_SOURCE_LABELS } from "../jobs.constants";

function describeCounts(counts: Record<ExternalIdLookupSource, number>) {
	return EXTERNAL_ID_LOOKUP_SOURCES.map(
		source => `${EXTERNAL_ID_SOURCE_LABELS[source]} ${counts[source]}`
	).join(", ");
}

export function describeExternalIdsReport(report: ExternalIdsReport) {
	return [
		`Candidates: ${report.candidates}, Processed: ${report.processed}, Not found: ${report.notFound}`,
		`IDs added: ${describeCounts(report.added)}`,
		`Ambiguous: ${describeCounts(report.ambiguous)}`
	].join(". ");
}
