import { type LibraryImportRowResult } from "./library-imports.constants";

export type LibraryImportRowReason =
	"possible_compilation" | "invalid_steam_id" | "missing_title";

export type LibraryImportRowCounts = Record<LibraryImportRowResult, number>;
