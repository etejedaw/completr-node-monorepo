import * as gameExternalService from "../../game-external/game-external.service";
import { Game } from "../game.model";
import { EXTERNAL_ID_PATTERNS } from "../games.constants";
import {
	type LibraryCatalogGame,
	type LibraryGameMatch,
	type LibraryGameQuery
} from "../games-library-lookup.interface";
import { indexByKeys } from "../utils/index-by-keys.util";
import { LibraryCatalog, toCatalogMatch } from "./library-catalog.service";

export async function loadLibraryCatalog() {
	const games = (await Game.findAll({
		attributes: ["id", "title", "code", "releaseAt", "isActive"],
		order: [
			["title", "ASC"],
			["id", "ASC"]
		],
		raw: true
	})) as LibraryCatalogGame[];
	return new LibraryCatalog(games);
}

export async function findLibraryGamesInCatalog(
	queries: readonly LibraryGameQuery[]
): Promise<Map<string, LibraryGameMatch>> {
	if (queries.length === 0) return new Map();
	return matchQueriesInCatalog(queries, await loadLibraryCatalog());
}

export async function matchQueriesInCatalog(
	queries: readonly LibraryGameQuery[],
	catalog: LibraryCatalog
): Promise<Map<string, LibraryGameMatch>> {
	const steamIds = queries
		.map(({ steamId }) => steamId)
		.filter(steamId => EXTERNAL_ID_PATTERNS.steam.test(steamId));
	const linksBySteamId = indexByKeys(
		await gameExternalService.findManyBySource("steam", steamIds),
		({ externalId }) => [externalId]
	);

	return new Map(
		queries.map(({ steamId, title }) => {
			const linkedIds = catalog.keepActiveIds(
				(linksBySteamId.get(steamId) ?? []).map(({ gameId }) => gameId)
			);
			const matchedIds =
				linkedIds.length > 0
					? linkedIds
					: catalog.findActiveByTitle(title).map(({ id }) => id);
			return [steamId, toCatalogMatch(matchedIds)];
		})
	);
}
