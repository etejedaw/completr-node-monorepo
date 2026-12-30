import {
	LIBRARY_IMPORT_ROW_RESULTS,
	type LibraryImportRowResult
} from "../library-imports.constants";
import { type LibraryImportRowCounts } from "../library-imports.types";

export function toRowResultCounts(
	groups: { result: LibraryImportRowResult; total: number }[]
): LibraryImportRowCounts {
	const totals = new Map(groups.map(({ result, total }) => [result, total]));
	return Object.fromEntries(
		LIBRARY_IMPORT_ROW_RESULTS.map(result => [
			result,
			totals.get(result) ?? 0
		])
	) as LibraryImportRowCounts;
}
