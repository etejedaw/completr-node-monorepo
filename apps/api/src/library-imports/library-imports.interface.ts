import { type RequestUser } from "../common/interfaces/request-user.interface";
import { type Logger } from "../common/logger/logger.interface";
import { type Game } from "../games/game.model";
import {
	type LibraryExternalLookupOptions,
	type LibraryGameMatch,
	type LibraryGameQuery
} from "../games/games-library-lookup.interface";
import { type LibraryImport } from "./library-import.model";
import { type LibraryImportRow } from "./library-import-row.model";
import { type LibraryImportRowResult } from "./library-imports.constants";
import {
	type LibraryImportRowCounts,
	type LibraryImportRowReason
} from "./library-imports.types";

export interface LibraryFileRow {
	title: string;
	steamId: string | null;
	result: Extract<
		LibraryImportRowResult,
		"pending" | "duplicate" | "invalid"
	>;
	reason: LibraryImportRowReason | null;
}

export interface CreateLibraryImportInput {
	user: RequestUser;
	rows: LibraryFileRow[];
	isPublic: boolean;
}

export interface LibraryImportOverview {
	libraryImport: LibraryImport;
	counts: LibraryImportRowCounts;
}

export interface ResolvedLibraryImportRow extends LibraryImportOverview {
	row: LibraryImportRow;
}

export interface UndoneLibraryImport extends LibraryImportOverview {
	removed: number;
	kept: number;
}

export interface RankedLibraryGame {
	game: Game;
	ratio: number;
}

export interface PendingLibraryRow extends LibraryGameQuery {
	id: string;
	position: number;
}

export interface LibraryRowSettlement {
	id: string;
	result: LibraryImportRowResult;
	reason: LibraryImportRowReason | null;
	candidateGameIds: string[];
	gameId: string | null;
	gameShelfId: string | null;
}

export interface LibraryRowMatch {
	row: PendingLibraryRow;
	match: LibraryGameMatch | null;
}

export interface LibraryImportBatch {
	rows: PendingLibraryRow[];
	onlineQueries: PendingLibraryRow[];
}

export interface LibraryImportBatchLimits {
	maxRows: number;
	maxOnlineQueries: number;
}

export interface LibraryImportSettlementInput {
	libraryImport: LibraryImport;
	platformId: string;
	shelfLimit: number | null;
	matches: LibraryRowMatch[];
}

export interface LibraryImportProcessorDependencies {
	findGamesInCatalog(
		queries: readonly LibraryGameQuery[]
	): Promise<Map<string, LibraryGameMatch>>;
	findGamesOnline(
		queries: readonly LibraryGameQuery[],
		options: LibraryExternalLookupOptions
	): Promise<{
		matches: Map<string, LibraryGameMatch>;
		rawgLookups: number;
	}>;
	requestExternalDataPopulation(): Promise<void>;
	logger: Logger;
}

export interface LibraryImportQueueDependencies {
	recoverInterrupted(): Promise<number>;
	claimNext(): Promise<LibraryImport | null>;
	process(libraryImport: LibraryImport, signal: AbortSignal): Promise<void>;
	recoveryDelayMs: number;
	logger: Logger;
}

export interface LibraryImportQueue {
	recover(): void;
	wake(): void;
	whenIdle(): Promise<void>;
	stop(): void;
}

export interface QuotaReservation {
	key: string;
	windowEndsAt: Date;
}
