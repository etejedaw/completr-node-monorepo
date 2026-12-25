import { sequelize } from "../../database/sequelize.database";
import * as externalDataAttemptsService from "../../external-data-attempts/external-data-attempts.service";
import * as gameExternalService from "../../game-external/game-external.service";
import * as gamesServiceError from "../errors/games.service-error";
import { Game } from "../game.model";
import {
	EXTERNAL_DATA_SOURCES,
	EXTERNAL_ID_LOOKUP_BATCH_SIZE,
	EXTERNAL_ID_LOOKUP_SOURCES,
	EXTERNAL_ID_RESOLVER_NAME,
	type ExternalDataSource
} from "../games.constants";
import {
	type CompleteExternalIdsOptions,
	type ExternalDataGame,
	type ExternalIdAssignment,
	type ExternalIdLookupMatch,
	type ExternalIdsReport,
	type GameMissingExternalIds
} from "../games-external-data.interface";
import { findUnshareableAssignments } from "../utils/find-unshareable-assignments.util";
import { indexByKeys } from "../utils/index-by-keys.util";
import { normalizeGameTitle } from "../utils/normalize-game-title.util";
import { resolveExternalId } from "../utils/resolve-external-id.util";
import { splitIntoBatches } from "../utils/split-into-batches.util";
import { toExternalIdCandidates } from "../utils/to-external-id-candidates.util";
import { getExternalIdResolver } from "./external-data-sources.service";
import { findActiveGamesForExternalData } from "./games-search.service";

export function assertExternalIdResolverAvailable() {
	requireExternalIdResolver();
}

function requireExternalIdResolver() {
	const resolver = getExternalIdResolver();
	if (!resolver)
		throw gamesServiceError.externalDataSourceUnavailableError([
			EXTERNAL_ID_RESOLVER_NAME
		]);
	return resolver;
}

export async function completeExternalIds({
	limit,
	isCancelled,
	onProgress
}: CompleteExternalIdsOptions): Promise<ExternalIdsReport> {
	const resolver = requireExternalIdResolver();

	const candidates = await findGamesMissingExternalIds();
	const report = emptyReport(candidates.length);
	await onProgress(structuredClone(report));

	const gamesWithoutSlugMatch: GameMissingExternalIds[] = [];
	for (const batch of toBatches(candidates.slice(0, limit))) {
		if (await isCancelled()) return { ...report, cancelled: true };

		const lookups = await matchBySlug(batch, slugs =>
			resolver.findGamesByRawgSlugs(slugs)
		);
		gamesWithoutSlugMatch.push(
			...lookups.filter(({ externalGames }) => externalGames.length === 0)
		);
		await settleLookups(
			lookups.filter(({ externalGames }) => externalGames.length > 0),
			report
		);
		await onProgress(structuredClone(report));
	}

	for (const batch of toBatches(gamesWithoutSlugMatch)) {
		if (await isCancelled()) return { ...report, cancelled: true };

		const lookups = await matchByTitle(batch, titles =>
			resolver.findGamesByTitles(titles)
		);
		await settleLookups(lookups, report);
		await onProgress(structuredClone(report));
	}

	return report;
}

function toBatches(games: readonly GameMissingExternalIds[]) {
	return splitIntoBatches(games, EXTERNAL_ID_LOOKUP_BATCH_SIZE);
}

function emptyReport(candidates: number): ExternalIdsReport {
	return {
		candidates,
		processed: 0,
		added: { hltb: 0, opencritic: 0, steam: 0, metacritic: 0 },
		ambiguous: { hltb: 0, opencritic: 0, steam: 0, metacritic: 0 },
		notFound: 0,
		cancelled: false
	};
}

async function findGamesMissingExternalIds(): Promise<
	GameMissingExternalIds[]
> {
	const [games, ...gameIdsBySource] = await Promise.all([
		findActiveGamesForExternalData(),
		...EXTERNAL_ID_LOOKUP_SOURCES.map(source =>
			gameExternalService.findGameIdsBySource(source)
		)
	]);
	const linkedGameIds = gameIdsBySource.map(gameIds => new Set(gameIds));

	return games
		.map(game => ({
			game: game.get({ plain: true }) as ExternalDataGame,
			missing: EXTERNAL_ID_LOOKUP_SOURCES.filter(
				(_, index) => !linkedGameIds[index]!.has(game.id)
			)
		}))
		.filter(({ missing }) => missing.length > 0);
}

async function matchBySlug(
	batch: readonly GameMissingExternalIds[],
	findGames: (
		slugs: string[]
	) => Promise<ExternalIdLookupMatch["externalGames"]>
): Promise<ExternalIdLookupMatch[]> {
	const slugOf = ({ game }: GameMissingExternalIds) =>
		game.code?.trim() ?? "";
	const externalGames = await findGames(batch.map(slugOf));
	const gamesBySlug = indexByKeys(
		externalGames,
		({ rawgSlugs }) => rawgSlugs
	);
	return batch.map(candidate => ({
		...candidate,
		externalGames: gamesBySlug.get(slugOf(candidate)) ?? []
	}));
}

async function matchByTitle(
	batch: readonly GameMissingExternalIds[],
	findGames: (
		titles: string[]
	) => Promise<ExternalIdLookupMatch["externalGames"]>
): Promise<ExternalIdLookupMatch[]> {
	const externalGames = await findGames(batch.map(({ game }) => game.title));
	const gamesByTitle = indexByKeys(externalGames, ({ labels }) =>
		labels.map(normalizeGameTitle).filter(Boolean)
	);
	return batch.map(candidate => ({
		...candidate,
		externalGames:
			gamesByTitle.get(normalizeGameTitle(candidate.game.title)) ?? []
	}));
}

async function settleLookups(
	lookups: readonly ExternalIdLookupMatch[],
	report: ExternalIdsReport
) {
	const resolvedLookups = lookups.map(resolveMissingIds);
	const resolutions = resolvedLookups.flat();
	const assignments = resolutions.flatMap(
		({ gameId, source, resolution }): ExternalIdAssignment[] =>
			resolution.status === "resolved"
				? [{ gameId, source, externalId: resolution.externalId }]
				: []
	);
	const ambiguous = resolutions.filter(
		({ resolution }) => resolution.status === "ambiguous"
	);

	const { added, unshareable } = await saveAssignments(assignments);

	report.processed += lookups.length;
	report.notFound += resolvedLookups.filter(gameResolutions =>
		gameResolutions.every(
			({ resolution }) => resolution.status === "not_found"
		)
	).length;
	for (const { source } of added) report.added[source]++;
	for (const { source } of [...ambiguous, ...unshareable])
		report.ambiguous[source]++;
}

function resolveMissingIds({
	game,
	missing,
	externalGames
}: ExternalIdLookupMatch) {
	return missing.map(source => ({
		gameId: game.id,
		source,
		resolution: resolveExternalId(
			game,
			toExternalIdCandidates(externalGames, source)
		)
	}));
}

async function saveAssignments(assignments: readonly ExternalIdAssignment[]) {
	const currentOwners =
		await gameExternalService.findByExternalIds(assignments);
	const claimants = await Game.findAll({
		where: {
			id: [
				...new Set(
					[...assignments, ...currentOwners].map(
						({ gameId }) => gameId
					)
				)
			]
		},
		attributes: ["id", "variant", "isActive"]
	});
	const activeGameIds = new Set(
		claimants.filter(game => game.isActive).map(game => game.id)
	);
	const gameIdsWithVariant = new Set(
		claimants.filter(game => game.variant?.trim()).map(game => game.id)
	);

	const activeAssignments = assignments.filter(({ gameId }) =>
		activeGameIds.has(gameId)
	);
	const unshareable = findUnshareableAssignments(
		activeAssignments,
		currentOwners,
		gameIdsWithVariant
	);
	const shareable = activeAssignments.filter(
		assignment => !unshareable.has(assignment)
	);
	return {
		added: await storeMissingIds(shareable),
		unshareable: [...unshareable]
	};
}

function storeMissingIds(assignments: readonly ExternalIdAssignment[]) {
	return sequelize.transaction(async transaction => {
		const createdRows = await gameExternalService.createMissing(
			assignments,
			transaction
		);
		const createdKeys = new Set(createdRows.map(assignmentKey));
		const added = assignments.filter(assignment =>
			createdKeys.has(assignmentKey(assignment))
		);
		await externalDataAttemptsService.clearMany(
			added.flatMap(({ gameId, source }) =>
				isExternalDataSource(source) ? [{ gameId, source }] : []
			),
			transaction
		);
		return added;
	});
}

function isExternalDataSource(source: string): source is ExternalDataSource {
	return (EXTERNAL_DATA_SOURCES as readonly string[]).includes(source);
}

function assignmentKey({ gameId, source }: { gameId: string; source: string }) {
	return `${gameId}:${source}`;
}
