import { type LibraryImportRowResult } from "./library-imports.constants";

export type LibraryImportRowReason =
	"possible_compilation" | "invalid_steam_id" | "missing_title";

export type ImportedGameOutcome = {
	status: Extract<
		LibraryImportRowResult,
		"added" | "already_owned" | "limit_reached"
	>;
	gameShelfId: string | null;
};

export type LibraryImportRowCounts = Record<LibraryImportRowResult, number>;
