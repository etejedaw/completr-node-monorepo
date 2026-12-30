import { type IgdbGame, type IgdbSteamGame } from "../../igdb/igdb.interface";
import {
	IGDB_BUNDLE_TYPE,
	LIBRARY_IGDB_SEARCH_LIMIT,
	LIBRARY_RAWG_SEARCH_PAGE_SIZE
} from "../games.constants";
import { type IgdbSource } from "../games-external-data.interface";
import {
	type LibraryExternalLookupOptions,
	type LibraryGameMatch,
	type LibraryGameQuery,
	type LibraryOnlineLookupDependencies,
	type LibraryOnlineLookupResult
} from "../games-library-lookup.interface";
import { igdbToGameMapper } from "../mappers/igdb-to-game.mapper";
import { rawgToGameMapper } from "../mappers/rawg-to-game.mapper";
import { indexByKeys } from "../utils/index-by-keys.util";
import { isSearchableIgdbGame } from "../utils/is-searchable-igdb-game.util";
import { normalizeGameTitle } from "../utils/normalize-game-title.util";
import { toSearchableTitle } from "../utils/to-searchable-title.util";
import {
	loadLibraryCatalog,
	matchQueriesInCatalog
} from "./games-library-catalog.service";
import { LibraryGameImporter } from "./library-game-importer.service";
import { LibraryLookupSource } from "./library-lookup-source.service";

export class LibraryOnlineLookup {
	constructor(
		private readonly dependencies: LibraryOnlineLookupDependencies
	) {}

	async findGames(
		queries: readonly LibraryGameQuery[],
		options: LibraryExternalLookupOptions
	): Promise<LibraryOnlineLookupResult> {
		if (queries.length === 0) return { matches: new Map(), rawgLookups: 0 };

		const catalog = await loadLibraryCatalog();
		const matches = await matchQueriesInCatalog(queries, catalog);
		const missing = queries.filter(
			({ steamId }) => matches.get(steamId)?.status === "not_found"
		);
		const batch = new LibraryLookupBatch(
			this.dependencies,
			new LibraryGameImporter(catalog, this.dependencies.registerGame),
			options
		);
		for (const [steamId, match] of await batch.resolve(missing))
			matches.set(steamId, match);
		return { matches, rawgLookups: batch.rawgLookups };
	}
}

class LibraryLookupBatch {
	rawgLookups = 0;
	private readonly rawgRequests = new LibraryLookupSource("rawg");
	private readonly igdbRequests = new LibraryLookupSource("igdb");
	private readonly igdb: IgdbSource | null;
	private readonly matchesByTitle = new Map<string, LibraryGameMatch>();
	private steamLookupFailed = false;

	constructor(
		private readonly dependencies: LibraryOnlineLookupDependencies,
		private readonly importer: LibraryGameImporter,
		private readonly options: LibraryExternalLookupOptions
	) {
		this.igdb = dependencies.getIgdbSource();
	}

	async resolve(queries: readonly LibraryGameQuery[]) {
		const matches = new Map<string, LibraryGameMatch>();
		if (queries.length === 0) return matches;

		const gamesBySteamId = await this.findIgdbGamesBySteamId(queries);
		for (const query of queries) {
			if (matches.has(query.steamId)) continue;
			const steamGames = gamesBySteamId.get(query.steamId) ?? [];
			matches.set(
				query.steamId,
				steamGames.length > 0
					? await this.matchSteamGames(query, steamGames)
					: await this.matchByTitle(query.title)
			);
		}
		return matches;
	}

	private async findIgdbGamesBySteamId(
		queries: readonly LibraryGameQuery[]
	): Promise<Map<string, IgdbSteamGame[]>> {
		const steamIds = queries.map(({ steamId }) => steamId);
		const steamGames = await this.askIgdb(igdb =>
			igdb.findGamesBySteamIds(steamIds)
		);
		this.steamLookupFailed = this.igdb !== null && steamGames === null;
		return indexByKeys(steamGames ?? [], ({ steamId }) => [steamId]);
	}

	private async matchSteamGames(
		{ steamId, title }: LibraryGameQuery,
		steamGames: readonly IgdbSteamGame[]
	): Promise<LibraryGameMatch> {
		const games = distinctIgdbGames(steamGames.map(({ game }) => game));
		const sameTitleGames = games.filter(({ name }) =>
			hasSameTitle(name, title)
		);
		const [onlyGame, ...others] =
			sameTitleGames.length > 0 ? sameTitleGames : games;
		if (!onlyGame || others.length > 0)
			return this.importer.findCandidates(
				"igdb",
				games.map(toIgdbReference)
			);
		const match = await this.importIgdbGame(onlyGame, steamId);
		if (
			match.status !== "possible_compilation" ||
			hasSameTitle(onlyGame.name, title)
		)
			return match;
		const matchByTitle = await this.matchByTitle(title);
		return matchByTitle.status === "not_found" ? match : matchByTitle;
	}

	private async matchByTitle(title: string): Promise<LibraryGameMatch> {
		const normalizedTitle = normalizeGameTitle(title);
		if (!normalizedTitle) return { status: "not_found" };

		const cataloged = this.importer.findByTitle(title);
		if (cataloged.status !== "not_found") return cataloged;

		const known = this.matchesByTitle.get(normalizedTitle);
		if (known)
			return known.status === "found"
				? { ...known, created: false }
				: known;

		const match = await this.searchTitle(toSearchableTitle(title));
		this.matchesByTitle.set(normalizedTitle, match);
		return match;
	}

	private async searchTitle(title: string): Promise<LibraryGameMatch> {
		const outcomes: LibraryGameMatch[] = [];
		if (this.options.allowRawg && this.dependencies.rawg.isEnabled) {
			const { match, isConclusive } = await this.searchRawg(title);
			if (isConclusive) return match;
			outcomes.push(match);
		}
		if (this.igdb) {
			const { match, isConclusive } = await this.searchIgdb(title);
			if (isConclusive) return match;
			outcomes.push(match);
		}

		const everySourceAnswered =
			outcomes.length > 0 &&
			!this.steamLookupFailed &&
			outcomes.every(({ status }) => status === "not_found");
		return { status: everySourceAnswered ? "not_found" : "unavailable" };
	}

	private async searchRawg(title: string) {
		const { rawg } = this.dependencies;
		if (!this.rawgRequests.isPaused) this.rawgLookups++;
		const results = await this.rawgRequests.ask(() =>
			rawg.searchGame(title, {
				page_size: LIBRARY_RAWG_SEARCH_PAGE_SIZE,
				exclude_additions: true
			})
		);
		if (!results) return inconclusive("unavailable");

		const [result, ...others] = results.filter(({ name }) =>
			hasSameTitle(name, title)
		);
		if (!result) return inconclusive("not_found");
		if (others.length > 0)
			return conclusive(
				await this.importer.findCandidates(
					"rawg",
					[result, ...others].map(({ id, name }) => ({
						externalId: String(id),
						title: name
					}))
				)
			);

		return conclusiveUnlessUnavailable(
			await this.importer.matchOrImport({
				source: "rawg",
				externalId: String(result.id),
				confirmedSteamId: null,
				isBundle: false,
				loadDetail: async () => {
					const detail = await this.rawgRequests.ask(() =>
						rawg.getGameById(result.id)
					);
					return detail && rawgToGameMapper(detail);
				}
			})
		);
	}

	private async searchIgdb(title: string) {
		const results = await this.askIgdb(igdb =>
			igdb.searchGame(title, { limit: LIBRARY_IGDB_SEARCH_LIMIT })
		);
		if (!results) return inconclusive("unavailable");

		const [game, ...others] = distinctIgdbGames(results).filter(
			candidate =>
				hasSameTitle(candidate.name, title) &&
				(isSearchableIgdbGame(candidate) || isBundle(candidate))
		);
		if (!game) return inconclusive("not_found");
		if (others.length > 0)
			return conclusive(
				await this.importer.findCandidates(
					"igdb",
					[game, ...others].map(toIgdbReference)
				)
			);
		return conclusiveUnlessUnavailable(
			await this.importIgdbGame(game, null)
		);
	}

	private importIgdbGame(game: IgdbGame, confirmedSteamId: string | null) {
		return this.importer.matchOrImport({
			source: "igdb",
			externalId: String(game.id),
			confirmedSteamId,
			isBundle: isBundle(game),
			loadDetail: () => Promise.resolve(igdbToGameMapper(game))
		});
	}

	private async askIgdb<T>(request: (igdb: IgdbSource) => Promise<T>) {
		const { igdb } = this;
		if (!igdb) return null;
		return this.igdbRequests.ask(async () => {
			await this.dependencies.getIgdbRequestPacer().waitForTurn();
			return request(igdb);
		});
	}
}

function conclusive(match: LibraryGameMatch) {
	return { match, isConclusive: true };
}

function inconclusive(status: "not_found" | "unavailable") {
	return { match: { status }, isConclusive: false };
}

function conclusiveUnlessUnavailable(match: LibraryGameMatch) {
	return { match, isConclusive: match.status !== "unavailable" };
}

function hasSameTitle(candidate: string, title: string) {
	return normalizeGameTitle(candidate) === normalizeGameTitle(title);
}

function isBundle(game: IgdbGame) {
	return game.game_type?.id === IGDB_BUNDLE_TYPE;
}

function toIgdbReference({ id, name }: IgdbGame) {
	return { externalId: String(id), title: name };
}

function distinctIgdbGames(games: readonly IgdbGame[]) {
	return [...new Map(games.map(game => [game.id, game])).values()];
}
