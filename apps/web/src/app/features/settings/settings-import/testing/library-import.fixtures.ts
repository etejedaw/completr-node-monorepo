import {
	type LibraryImport,
	type LibraryImportRow,
	type LibraryImportRowResult
} from "../../../../core/models";

const NO_ROWS: Record<LibraryImportRowResult, number> = {
	pending: 0,
	added: 0,
	already_owned: 0,
	duplicate: 0,
	not_found: 0,
	ambiguous: 0,
	limit_reached: 0,
	source_unavailable: 0,
	invalid: 0,
	undone: 0
};

export function importCounts(
	overrides: Partial<Record<LibraryImportRowResult, number>>
): Record<LibraryImportRowResult, number> {
	return { ...NO_ROWS, ...overrides };
}

export function libraryImport(
	overrides: Partial<LibraryImport> = {}
): LibraryImport {
	return {
		id: "i1",
		type: "library",
		status: "completed",
		isPublic: true,
		totalRows: 60,
		processedRows: 60,
		counts: importCounts({ added: 57, not_found: 2, ambiguous: 1 }),
		hasNewCatalogGames: false,
		createdAt: "2026-12-01T12:00:00.000Z",
		completedAt: "2026-12-01T12:05:00.000Z",
		...overrides
	};
}

export function libraryImportRow(
	overrides: Partial<LibraryImportRow> = {}
): LibraryImportRow {
	return {
		id: "r1",
		position: 1,
		title: "Celeste",
		steamId: "504230",
		result: "not_found",
		reason: null,
		game: null,
		...overrides
	};
}
