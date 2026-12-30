import { type BacklogEntry } from "../../core/models";

export function compilationSummaryLabel(
	entry: Pick<BacklogEntry, "compilationPartsCount">
): string {
	const count = entry.compilationPartsCount;
	if (!count) return "Compilation";
	return `Compilation · ${count} ${count === 1 ? "game" : "games"}`;
}
