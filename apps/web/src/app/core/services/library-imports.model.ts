import {
	type LibraryImport,
	type LibraryImportRow,
	type LibraryImportRowResult,
	type LibraryImportType
} from "../models";

export interface LibraryImportUpload {
	file: Blob;
	type: LibraryImportType;
	isPublic: boolean;
}

export interface ImportSpace {
	used: number;
	limit: number | null;
}

export interface LatestLibraryImport {
	import: LibraryImport | null;
	shelf: ImportSpace;
	wishlist: ImportSpace;
}

export interface LibraryImportsQuery {
	limit: number;
	offset: number;
}

export interface LibraryImportsPage {
	imports: LibraryImport[];
	total: number;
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
