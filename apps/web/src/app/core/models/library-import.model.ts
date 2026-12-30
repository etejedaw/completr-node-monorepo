export type LibraryImportType = "library" | "wishlist";

export type LibraryImportStatus =
	"queued" | "running" | "completed" | "failed" | "undone";

export type LibraryImportRowResult =
	| "pending"
	| "added"
	| "already_owned"
	| "duplicate"
	| "not_found"
	| "ambiguous"
	| "limit_reached"
	| "source_unavailable"
	| "invalid"
	| "undone";

export interface LibraryImport {
	id: string;
	type: LibraryImportType;
	status: LibraryImportStatus;
	isPublic: boolean;
	totalRows: number;
	processedRows: number;
	counts: Record<LibraryImportRowResult, number>;
	hasNewCatalogGames: boolean;
	createdAt: string;
	completedAt: string | null;
}

export interface LibraryImportRowGame {
	id: string;
	code: string;
	title: string;
	coverUrl: string | null;
	backgroundUrl: string | null;
}

export interface LibraryImportRow {
	id: string;
	position: number;
	title: string;
	steamId: string | null;
	result: LibraryImportRowResult;
	reason: string | null;
	game: LibraryImportRowGame | null;
}

export interface LibraryImportGame extends LibraryImportRowGame {
	releaseAt: string | null;
}

export interface LibraryImportSuggestion extends LibraryImportGame {
	ratio: number;
}
