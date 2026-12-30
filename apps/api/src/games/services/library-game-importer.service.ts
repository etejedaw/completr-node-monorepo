import { ServiceError } from "../../common/errors/service-error";
import { PinoLogger } from "../../common/logger/pino.logger";
import { titleToSlug } from "../../common/utils/title-to-slug.util";
import * as gameExternalService from "../../game-external/game-external.service";
import { type RawgMappedData } from "../games.interface";
import {
	type LibraryCatalogGame,
	type LibraryExternalGame,
	type LibraryExternalId,
	type LibraryExternalReference,
	type LibraryGameMatch,
	type LibraryOnlineLookupDependencies
} from "../games-library-lookup.interface";
import { isReleaseYearMismatch } from "../utils/is-release-year-mismatch.util";
import { loadLibraryCatalog } from "./games-library-catalog.service";
import { type LibraryCatalog, toCatalogMatch } from "./library-catalog.service";

const CONCURRENT_REGISTRATION_ERRORS = new Set([
	"GAME_UNIQUE_CONSTRAINT",
	"GAME_VARIANT_REQUIRED"
]);

const logger = new PinoLogger("LibraryLookup");

export class LibraryGameImporter {
	constructor(
		private catalog: LibraryCatalog,
		private readonly registerGame: LibraryOnlineLookupDependencies["registerGame"]
	) {}

	findByTitle(title: string): LibraryGameMatch {
		return toCatalogMatch(
			this.catalog.findActiveByTitle(title).map(({ id }) => id)
		);
	}

	async matchOrImport(
		external: LibraryExternalGame
	): Promise<LibraryGameMatch> {
		try {
			const linked = await this.findLinked(external);
			if (linked) return linked;

			const detail = await external.loadDetail();
			if (!detail) return { status: "unavailable" };
			return await this.matchDetailOrImport(external, detail);
		} catch (error) {
			logger.warn("matchOrImport", "external game not imported", {
				source: external.source,
				externalId: external.externalId,
				error
			});
			return { status: "unavailable" };
		}
	}

	async findCandidates(
		source: LibraryExternalGame["source"],
		references: readonly LibraryExternalReference[]
	): Promise<LibraryGameMatch> {
		const linkedIds = await this.findLinkedIds(
			source,
			references.map(({ externalId }) => externalId)
		);
		const sameTitleIds = references.flatMap(({ title }) =>
			this.catalog.findActiveByTitle(title).map(({ id }) => id)
		);
		const candidateIds = this.catalog.keepActiveIds([
			...linkedIds,
			...sameTitleIds
		]);
		return candidateIds.length > 0
			? { status: "ambiguous", candidateIds }
			: { status: "not_found" };
	}

	private async findLinked(
		external: LibraryExternalGame
	): Promise<LibraryGameMatch | null> {
		const linkedIds = await this.findLinkedIds(external.source, [
			external.externalId
		]);
		if (linkedIds.length === 0) return null;

		const match = toCatalogMatch(this.catalog.keepActiveIds(linkedIds));
		if (match.status === "found")
			await this.saveMissingIds(match.gameId, external);
		return match;
	}

	private async findLinkedIds(
		source: LibraryExternalGame["source"],
		externalIds: readonly string[]
	) {
		const links = await gameExternalService.findManyBySource(
			source,
			externalIds
		);
		const linkedIds = links.map(({ gameId }) => gameId);
		if (linkedIds.some(gameId => !this.catalog.has(gameId)))
			this.catalog = await loadLibraryCatalog();
		return linkedIds;
	}

	private async matchDetailOrImport(
		external: LibraryExternalGame,
		detail: RawgMappedData
	): Promise<LibraryGameMatch> {
		const cataloged = await this.matchDetail(external, detail);
		if (cataloged) return cataloged;

		try {
			return await this.importGame(external, detail);
		} catch (error) {
			if (!isConcurrentRegistration(error)) throw error;
			this.catalog = await loadLibraryCatalog();
			const importedMeanwhile =
				(await this.findLinked(external)) ??
				(await this.matchDetail(external, detail));
			if (!importedMeanwhile) throw error;
			return importedMeanwhile;
		}
	}

	private async matchDetail(
		external: LibraryExternalGame,
		{ game }: RawgMappedData
	): Promise<LibraryGameMatch | null> {
		const code = titleToSlug(game.title);
		const sameCode = this.catalog.findByCode(code);
		const namesakes = distinctGames([
			...this.catalog.findActiveByTitle(game.title),
			...(sameCode?.isActive ? [sameCode] : [])
		]);

		if (namesakes.length > 0)
			return this.matchNamesakes(external, game.releaseAt, namesakes);
		if (external.isBundle) return { status: "possible_compilation" };
		if (!code || sameCode) return { status: "not_found" };
		return null;
	}

	private async matchNamesakes(
		external: LibraryExternalGame,
		releaseAt: string | undefined,
		namesakes: readonly LibraryCatalogGame[]
	): Promise<LibraryGameMatch> {
		const ambiguous: LibraryGameMatch = {
			status: "ambiguous",
			candidateIds: namesakes.map(({ id }) => id)
		};
		const releaseYear = releaseAt
			? new Date(releaseAt).getUTCFullYear()
			: null;
		const [sameGame, ...others] = namesakes.filter(
			namesake => !isReleaseYearMismatch(namesake.releaseAt, releaseYear)
		);
		if (!sameGame || others.length > 0) return ambiguous;

		const links = await gameExternalService.findByGameId(sameGame.id);
		const isLinkedToAnotherGame = links.some(
			link =>
				link.source === external.source &&
				link.externalId !== external.externalId
		);
		if (isLinkedToAnotherGame) return ambiguous;

		await this.saveMissingIds(sameGame.id, external);
		return { status: "found", gameId: sameGame.id, created: false };
	}

	private async importGame(
		external: LibraryExternalGame,
		detail: RawgMappedData
	): Promise<LibraryGameMatch> {
		const game = await this.registerGame(
			detail,
			{ source: external.source, externalId: external.externalId },
			await this.assignableIds(external, null)
		);
		this.catalog.add(game);
		return { status: "found", gameId: game.id, created: true };
	}

	private async saveMissingIds(
		gameId: string,
		external: LibraryExternalGame
	) {
		const externalIds = await this.assignableIds(external, gameId);
		await gameExternalService.createMissing(
			externalIds.map(externalId => ({ gameId, ...externalId }))
		);
	}

	private async assignableIds(
		{ source, externalId, confirmedSteamId }: LibraryExternalGame,
		gameId: string | null
	): Promise<LibraryExternalId[]> {
		const sourceId: LibraryExternalId = { source, externalId };
		if (!confirmedSteamId) return [sourceId];

		const owners = await gameExternalService.findManyBySource("steam", [
			confirmedSteamId
		]);
		if (owners.some(owner => owner.gameId !== gameId)) return [sourceId];
		return [sourceId, { source: "steam", externalId: confirmedSteamId }];
	}
}

function distinctGames(games: readonly LibraryCatalogGame[]) {
	return [...new Map(games.map(game => [game.id, game])).values()];
}

function isConcurrentRegistration(error: unknown) {
	return (
		error instanceof ServiceError &&
		CONCURRENT_REGISTRATION_ERRORS.has(error.code)
	);
}
