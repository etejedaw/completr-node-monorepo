import { PinoLogger } from "../../common/logger/pino.logger";
import { describeFailure } from "../../common/utils/describe-failure.util";
import * as gamesService from "../../games/games.service";
import { type LibraryGameMatch } from "../../games/games-library-lookup.interface";
import * as jobsService from "../../jobs/jobs.service";
import * as usersService from "../../users/services/users.service";
import * as libraryImportsServiceError from "../errors/library-imports.service-error";
import { LibraryImport } from "../library-import.model";
import { LibraryImportRow } from "../library-import-row.model";
import {
	CATALOG_LOOKUP_BATCH_SIZE,
	ONLINE_LOOKUP_BATCH_SIZE,
	RAWG_LOOKUPS_PER_IMPORT,
	SETTLEMENT_BATCH_SIZE
} from "../library-imports.constants";
import {
	type LibraryImportProcessorDependencies,
	type LibraryRowMatch,
	type PendingLibraryRow
} from "../library-imports.interface";
import { takeImportBatch } from "../utils/take-import-batch.util";
import { importDestinationOf } from "./library-import-destinations.service";
import { settleImportBatch } from "./library-import-settlement.service";
import { findSteamPlatform } from "./steam-platform.service";

const OPERATION = "library import";

const SYSTEM_DEPENDENCIES: LibraryImportProcessorDependencies = {
	findGamesInCatalog: queries =>
		gamesService.findLibraryGamesInCatalog(queries),
	findGamesOnline: (queries, options) =>
		gamesService.findLibraryGamesOnline(queries, options),
	requestExternalDataPopulation: () =>
		jobsService.requestPopulateExternalData(),
	logger: new PinoLogger("LibraryImports")
};

let dependencies = SYSTEM_DEPENDENCIES;

export function registerLibraryImportDependencies(
	overrides: Partial<LibraryImportProcessorDependencies>
) {
	dependencies = { ...SYSTEM_DEPENDENCIES, ...overrides };
}

export async function requeueInterruptedImports() {
	const [requeuedCount] = await LibraryImport.update(
		{ status: "queued" },
		{ where: { status: "running" } }
	);
	return requeuedCount;
}

export async function claimNextImport(): Promise<LibraryImport | null> {
	const next = await LibraryImport.findOne({
		where: { status: "queued" },
		order: [
			["queuedAt", "ASC"],
			["id", "ASC"]
		]
	});
	if (!next) return null;
	return next.update({ status: "running" });
}

async function findPendingRows(importId: string): Promise<PendingLibraryRow[]> {
	const rows = await LibraryImportRow.findAll({
		where: { importId, result: "pending" },
		attributes: ["id", "position", "title", "steamId"],
		order: [
			["position", "ASC"],
			["id", "ASC"]
		]
	});
	return rows.flatMap(({ id, position, title, steamId }) =>
		steamId ? [{ id, position, title, steamId }] : []
	);
}

function toLookupQueries(rows: readonly PendingLibraryRow[]) {
	return rows.map(({ steamId, title }) => ({ steamId, title }));
}

async function findCatalogMatches(rows: readonly PendingLibraryRow[]) {
	const matches = new Map<string, LibraryGameMatch>();
	for (
		let start = 0;
		start < rows.length;
		start += CATALOG_LOOKUP_BATCH_SIZE
	) {
		const batch = rows.slice(start, start + CATALOG_LOOKUP_BATCH_SIZE);
		const batchMatches = await dependencies.findGamesInCatalog(
			toLookupQueries(batch)
		);
		for (const [steamId, match] of batchMatches)
			if (match.status !== "not_found") matches.set(steamId, match);
	}
	return matches;
}

async function resolveOwnerLimit({ userId, type }: LibraryImport) {
	const owner = await usersService.findUserById(userId);
	if (!owner) throw libraryImportsServiceError.ownerInactiveError();
	return importDestinationOf(type).resolveLimit(owner);
}

function remainingRawgLookups(libraryImport: LibraryImport) {
	return Math.max(RAWG_LOOKUPS_PER_IMPORT - libraryImport.rawgLookups, 0);
}

function onlineBatchSize(libraryImport: LibraryImport) {
	return Math.min(
		ONLINE_LOOKUP_BATCH_SIZE,
		remainingRawgLookups(libraryImport) || ONLINE_LOOKUP_BATCH_SIZE
	);
}

async function findOnlineMatches(
	libraryImport: LibraryImport,
	queries: readonly PendingLibraryRow[]
): Promise<Map<string, LibraryGameMatch>> {
	if (queries.length === 0) return new Map();
	const { matches, rawgLookups } = await dependencies.findGamesOnline(
		toLookupQueries(queries),
		{ allowRawg: remainingRawgLookups(libraryImport) > 0 }
	);
	const createdGames = [...matches.values()].some(
		match => match.status === "found" && match.created
	);
	if (rawgLookups > 0 || createdGames)
		await libraryImport.update({
			rawgLookups: libraryImport.rawgLookups + rawgLookups,
			hasNewCatalogGames: libraryImport.hasNewCatalogGames || createdGames
		});
	return matches;
}

async function processPendingRows(
	libraryImport: LibraryImport,
	signal: AbortSignal
) {
	const { userId, type } = libraryImport;
	const destination = importDestinationOf(type);
	const platform = await findSteamPlatform();
	const pendingRows = await findPendingRows(libraryImport.id);
	const catalogMatches = await findCatalogMatches(pendingRows);

	let nextRow = 0;
	while (nextRow < pendingRows.length && !signal.aborted) {
		const limit = await resolveOwnerLimit(libraryImport);
		const isDestinationFull =
			limit !== null && (await destination.countEntries(userId)) >= limit;
		const { rows, onlineQueries } = takeImportBatch(
			pendingRows,
			nextRow,
			catalogMatches,
			{
				maxRows: SETTLEMENT_BATCH_SIZE,
				maxOnlineQueries: isDestinationFull
					? 0
					: onlineBatchSize(libraryImport)
			}
		);
		const onlineMatches = await findOnlineMatches(
			libraryImport,
			onlineQueries
		);
		const lookedUpOnline = new Set(onlineQueries);
		const matches = rows.map((row): LibraryRowMatch => {
			const match =
				catalogMatches.get(row.steamId) ??
				onlineMatches.get(row.steamId);
			if (match || !lookedUpOnline.has(row))
				return { row, match: match ?? null };
			return { row, match: { status: "unavailable" } };
		});
		await settleImportBatch({
			libraryImport,
			platformId: platform.id,
			limit,
			matches
		});
		nextRow += rows.length;
	}
}

async function finishImport(
	{ id }: LibraryImport,
	status: "completed" | "failed"
) {
	await LibraryImport.update(
		{ status, completedAt: new Date() },
		{ where: { id, status: "running" } }
	);
}

function requestDataForNewGames({ id, hasNewCatalogGames }: LibraryImport) {
	if (!hasNewCatalogGames) return;
	const { requestExternalDataPopulation, logger } = dependencies;
	requestExternalDataPopulation().catch((error: unknown) =>
		logger.warn(OPERATION, "external data not requested", {
			importId: id,
			error: describeFailure(error)
		})
	);
}

export async function processLibraryImport(
	libraryImport: LibraryImport,
	signal: AbortSignal
): Promise<void> {
	const { logger } = dependencies;
	const importId = libraryImport.id;
	logger.info(OPERATION, "started", { importId });
	try {
		await processPendingRows(libraryImport, signal);
		if (signal.aborted) return;
		await finishImport(libraryImport, "completed");
		logger.info(OPERATION, "completed", { importId });
	} catch (error) {
		if (signal.aborted) return;
		logger.error(OPERATION, "failed", {
			importId,
			error: describeFailure(error)
		});
		await finishImport(libraryImport, "failed");
	}
	requestDataForNewGames(libraryImport);
}
