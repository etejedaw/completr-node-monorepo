import { type LibraryGameMatch } from "../../games/games-library-lookup.interface";
import {
	type LibraryImportBatch,
	type LibraryImportBatchLimits,
	type PendingLibraryRow
} from "../library-imports.interface";

export function takeImportBatch(
	pendingRows: readonly PendingLibraryRow[],
	start: number,
	catalogMatches: ReadonlyMap<string, LibraryGameMatch>,
	{ maxRows, maxOnlineQueries }: LibraryImportBatchLimits
): LibraryImportBatch {
	const rows: PendingLibraryRow[] = [];
	const onlineQueries: PendingLibraryRow[] = [];
	for (const row of pendingRows.slice(start, start + maxRows)) {
		const needsOnlineLookup =
			maxOnlineQueries > 0 && !catalogMatches.has(row.steamId);
		if (needsOnlineLookup && onlineQueries.length === maxOnlineQueries)
			break;
		if (needsOnlineLookup) onlineQueries.push(row);
		rows.push(row);
	}
	return { rows, onlineQueries };
}
