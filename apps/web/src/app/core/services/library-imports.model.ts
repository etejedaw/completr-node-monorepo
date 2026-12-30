import {
	type LibraryImport,
	type LibraryImportRow,
	type LibraryImportRowResult
} from "../models";

export interface ShelfUsage {
	used: number;
	limit: number | null;
}

export interface LatestLibraryImport {
	import: LibraryImport | null;
	shelf: ShelfUsage;
}

export interface LibraryImportRowsQuery {
	result: LibraryImportRowResult | null;
	limit: number;
	offset: number;
}

export interface LibraryImportRowsPage {
	rows: LibraryImportRow[];
	total: number;
}

export interface ResolvedLibraryImportRow {
	row: LibraryImportRow;
	import: LibraryImport;
}

export interface UndoneLibraryImport {
	removed: number;
	kept: number;
	import: LibraryImport;
}
