import {
	type LibraryImport,
	type LibraryImportRow,
	type LibraryImportRowResult,
	type LibraryImportStatus,
	type LibraryImportType
} from "../../../core/models";
import { IMPORT_COPY } from "./import-copy";
import {
	type ImportResultDisplay,
	type ImportStatusDisplay
} from "./import-display.model";

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");

export const IMPORT_DATE_FORMAT = "MMM d, y · HH:mm";

const STATUS_DISPLAY: Record<LibraryImportStatus, ImportStatusDisplay> = {
	queued: { label: "In line", icon: "schedule", tone: "muted" },
	running: { label: "In progress", icon: "sync", tone: "info" },
	completed: { label: "Finished", icon: "check_circle", tone: "success" },
	failed: { label: "Stopped early", icon: "error_outline", tone: "warning" },
	undone: { label: "Undone", icon: "undo", tone: "muted" }
};

const HEADINGS: Record<Exclude<LibraryImportStatus, "running">, string> = {
	queued: "Your import is in line",
	completed: "Import finished",
	failed: "The import stopped early",
	undone: "Import undone"
};

const LIBRARY_RESULT_DISPLAY: Record<
	LibraryImportRowResult,
	ImportResultDisplay
> = {
	added: {
		label: "Added",
		icon: "check_circle",
		tone: "success",
		explanation: "Added to My Shelf."
	},
	already_owned: {
		label: "Already on My Shelf",
		icon: "shelves",
		tone: "neutral",
		explanation: "It was already on My Shelf, so nothing changed."
	},
	duplicate: {
		label: "Repeated",
		icon: "content_copy",
		tone: "neutral",
		explanation: "Another row of your file is the same game."
	},
	not_found: {
		label: "Not found",
		icon: "search_off",
		tone: "warning",
		explanation: "We couldn't match this title to a game."
	},
	ambiguous: {
		label: "Needs your pick",
		icon: "help_outline",
		tone: "info",
		explanation: "More than one game fits this title."
	},
	limit_reached: {
		label: "No space left",
		icon: "inventory_2",
		tone: "warning",
		explanation: "My Shelf was full. Make room there and retry the import."
	},
	source_unavailable: {
		label: "Couldn't check",
		icon: "cloud_off",
		tone: "warning",
		explanation:
			"The game database didn't answer. Retry the import in a while."
	},
	invalid: {
		label: "Unreadable",
		icon: "error_outline",
		tone: "danger",
		explanation: "We couldn't read this row of your file."
	},
	pending: {
		label: "Not checked",
		icon: "schedule",
		tone: "muted",
		explanation: "The import stopped before reaching this game."
	},
	undone: {
		label: "Removed",
		icon: "undo",
		tone: "muted",
		explanation: "Taken off My Shelf when you undid the import."
	}
};

const WISHLIST_RESULT_DISPLAY: Record<
	LibraryImportRowResult,
	ImportResultDisplay
> = {
	...LIBRARY_RESULT_DISPLAY,
	added: {
		...LIBRARY_RESULT_DISPLAY.added,
		explanation: "Added to Want to Get."
	},
	already_owned: {
		...LIBRARY_RESULT_DISPLAY.already_owned,
		label: "Already on Want to Get",
		icon: IMPORT_COPY.wishlist.icon,
		explanation: "It was already on Want to Get, so nothing changed."
	},
	limit_reached: {
		...LIBRARY_RESULT_DISPLAY.limit_reached,
		explanation:
			"Want to Get was full. Make room there and retry the import."
	},
	undone: {
		...LIBRARY_RESULT_DISPLAY.undone,
		explanation: "Taken off Want to Get when you undid the import."
	}
};

const RESULT_DISPLAY: Record<
	LibraryImportType,
	Record<LibraryImportRowResult, ImportResultDisplay>
> = {
	library: LIBRARY_RESULT_DISPLAY,
	wishlist: WISHLIST_RESULT_DISPLAY
};

const REASON_EXPLANATIONS: Readonly<Record<string, string>> = {
	possible_compilation:
		"This looks like a pack with several games. Find the ones it includes and add them yourself, or pick a match here.",
	invalid_steam_id: "The id in this row isn't a valid Steam id.",
	missing_title: "This row has no title."
};

const RESULTS_IN_ORDER = Object.keys(
	LIBRARY_RESULT_DISPLAY
) as LibraryImportRowResult[];

const RETRYABLE_RESULTS: readonly LibraryImportRowResult[] = [
	"not_found",
	"source_unavailable",
	"limit_reached"
];

const LEFT_OUT_RESULTS: readonly LibraryImportRowResult[] = [
	...RETRYABLE_RESULTS,
	"ambiguous",
	"invalid"
];

const MATCHABLE_RESULTS: ReadonlySet<LibraryImportRowResult> = new Set([
	"not_found",
	"ambiguous"
]);

export function importStatusDisplay(
	status: LibraryImportStatus
): ImportStatusDisplay {
	return STATUS_DISPLAY[status];
}

export function importHeading({ status, type }: LibraryImport): string {
	return status === "running"
		? IMPORT_COPY[type].runningHeading
		: HEADINGS[status];
}

export function importOutcome({ status, type, counts }: LibraryImport): string {
	const added = `${countOfGames(counts.added)} added to ${IMPORT_COPY[type].destination}`;
	if (status === "failed") return `${added} before it stopped.`;
	const leftOut = LEFT_OUT_RESULTS.reduce(
		(total, result) => total + counts[result],
		0
	);
	return leftOut > 0
		? `${added}. ${countOfGames(leftOut)} couldn't be added.`
		: `${added}.`;
}

export function importGamesSummary({ status, counts }: LibraryImport): string {
	return status === "undone"
		? `${countOfGames(counts.undone)} removed`
		: `${countOfGames(counts.added)} added`;
}

export function importResultDisplay(
	type: LibraryImportType,
	result: LibraryImportRowResult
): ImportResultDisplay {
	return RESULT_DISPLAY[type][result];
}

export function rowExplanation(
	type: LibraryImportType,
	row: LibraryImportRow
): string {
	if (row.reason !== null && Object.hasOwn(REASON_EXPLANATIONS, row.reason))
		return REASON_EXPLANATIONS[row.reason];
	return RESULT_DISPLAY[type][row.result].explanation;
}

export function rowTitle(row: LibraryImportRow): string {
	return row.game?.title || row.title || `Row ${row.position}`;
}

export function resultsPresentIn(
	libraryImport: LibraryImport
): LibraryImportRowResult[] {
	return RESULTS_IN_ORDER.filter(result => libraryImport.counts[result] > 0);
}

export function isImportActive(libraryImport: LibraryImport | null): boolean {
	return (
		libraryImport?.status === "queued" ||
		libraryImport?.status === "running"
	);
}

export function canMatchRow(
	libraryImport: LibraryImport,
	row: LibraryImportRow
): boolean {
	return (
		libraryImport.status !== "undone" && MATCHABLE_RESULTS.has(row.result)
	);
}

export function canRetryImport(libraryImport: LibraryImport): boolean {
	return (
		(libraryImport.status === "completed" ||
			libraryImport.status === "failed") &&
		RETRYABLE_RESULTS.some(result => libraryImport.counts[result] > 0)
	);
}

export function canUndoImport(libraryImport: LibraryImport): boolean {
	return (
		(libraryImport.status === "completed" ||
			libraryImport.status === "failed") &&
		libraryImport.counts.added > 0
	);
}

export function formatCount(count: number): string {
	return NUMBER_FORMAT.format(count);
}

export function countOfGames(count: number): string {
	return `${formatCount(count)} ${count === 1 ? "game" : "games"}`;
}
