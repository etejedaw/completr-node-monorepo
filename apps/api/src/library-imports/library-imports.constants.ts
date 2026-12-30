export const LIBRARY_IMPORT_TYPES = ["library", "wishlist"] as const;

export type LibraryImportType = (typeof LIBRARY_IMPORT_TYPES)[number];

export const LIBRARY_IMPORT_STATUSES = [
	"queued",
	"running",
	"completed",
	"failed",
	"undone"
] as const;

export type LibraryImportStatus = (typeof LIBRARY_IMPORT_STATUSES)[number];

export const LIBRARY_IMPORT_ROW_RESULTS = [
	"pending",
	"added",
	"already_owned",
	"duplicate",
	"not_found",
	"ambiguous",
	"limit_reached",
	"source_unavailable",
	"invalid",
	"undone"
] as const;

export type LibraryImportRowResult =
	(typeof LIBRARY_IMPORT_ROW_RESULTS)[number];

export const ACTIVE_IMPORT_STATUSES: LibraryImportStatus[] = [
	"queued",
	"running"
];

export const REQUEUED_ROW_RESULTS: LibraryImportRowResult[] = [
	"not_found",
	"source_unavailable",
	"limit_reached"
];

export const RESOLVABLE_ROW_RESULTS: LibraryImportRowResult[] = [
	"not_found",
	"ambiguous"
];

export const LIBRARY_FILE_MEDIA_TYPE = "text/csv";
export const LIBRARY_FILE_MAX_BYTES = 1024 * 1024;
export const LIBRARY_FILE_MAX_ROWS = 5000;
export const LIBRARY_FILE_TITLE_COLUMN = "game";
export const LIBRARY_FILE_ID_COLUMN = "id";

export const DISTINCTIVE_FILE_COLUMNS: Record<LibraryImportType, string[]> = {
	library: ["hours", "last_played"],
	wishlist: ["rank", "added"]
};

export const ROW_TITLE_MAX_LENGTH = 300;

export const ROW_INSERT_BATCH_SIZE = 1000;
export const CATALOG_LOOKUP_BATCH_SIZE = 500;
export const SETTLEMENT_BATCH_SIZE = 200;
export const ONLINE_LOOKUP_BATCH_SIZE = 25;
export const RAWG_LOOKUPS_PER_IMPORT = 200;

export const QUEUE_RECOVERY_DELAY_MS = 30_000;

export const STEAM_PLATFORM_CODE = "steam";

export const DEFAULT_ROWS_PAGE_SIZE = 50;
export const DEFAULT_IMPORTS_PAGE_SIZE = 10;
export const MAX_IMPORTS_PAGE_SIZE = 50;
export const MAX_ROW_CANDIDATES = 10;
export const MAX_SUGGESTIONS = 12;

export const IMPORT_GAME_ATTRS = [
	"id",
	"code",
	"title",
	"coverUrl",
	"backgroundUrl"
];
