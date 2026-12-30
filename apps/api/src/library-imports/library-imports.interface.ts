import { type Transaction } from "sequelize";

import { type ServiceError } from "../common/errors/service-error";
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
import {
	type LibraryImportRowResult,
	type LibraryImportType
} from "./library-imports.constants";
import {
	type ImportedGameOutcome,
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
	type: LibraryImportType;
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

export interface ImportedGame {
	rowId: string;
	gameId: string;
	addedAt: Date;
}

export interface AddImportedGamesInput {
	userId: string;
	platformId: string;
	isPublic: boolean;
	limit: number | null;
	games: ImportedGame[];
}

export interface AddedLibraryRow {
	id: string;
	gameShelfId: string | null;
}

export interface LibraryImportDestination {
	withLock<Result>(
		userId: string,
		work: (transaction: Transaction) => Promise<Result>
	): Promise<Result>;
	resolveLimit(
		user: Pick<RequestUser, "id" | "role">
	): Promise<number | null>;
	countEntries(userId: string): Promise<number>;
	limitReachedError(): ServiceError;
	addGames(
		input: AddImportedGamesInput,
		transaction: Transaction
	): Promise<Map<string, ImportedGameOutcome>>;
	removeAddedGames(
		userId: string,
		rows: AddedLibraryRow[],
		transaction: Transaction
	): Promise<{ removed: number; kept: number }>;
}

export interface LibraryImportSettlementInput {
	libraryImport: LibraryImport;
	platformId: string;
	limit: number | null;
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
