import {
	type LibraryCatalogGame,
	type LibraryGameMatch
} from "../games-library-lookup.interface";
import { normalizeGameTitle } from "../utils/normalize-game-title.util";

export class LibraryCatalog {
	private readonly gamesById = new Map<string, LibraryCatalogGame>();
	private readonly gamesByCode = new Map<string, LibraryCatalogGame>();
	private readonly activeGamesByTitle = new Map<
		string,
		LibraryCatalogGame[]
	>();

	constructor(games: readonly LibraryCatalogGame[]) {
		for (const game of games) this.add(game);
	}

	add(game: LibraryCatalogGame) {
		this.gamesById.set(game.id, game);
		this.gamesByCode.set(game.code, game);
		if (!game.isActive) return;
		const title = normalizeGameTitle(game.title);
		const sameTitle = this.activeGamesByTitle.get(title);
		if (sameTitle) sameTitle.push(game);
		else this.activeGamesByTitle.set(title, [game]);
	}

	has(gameId: string) {
		return this.gamesById.has(gameId);
	}

	findByCode(code: string) {
		return this.gamesByCode.get(code);
	}

	findActiveByTitle(title: string): readonly LibraryCatalogGame[] {
		const normalizedTitle = normalizeGameTitle(title);
		if (!normalizedTitle) return [];
		return this.activeGamesByTitle.get(normalizedTitle) ?? [];
	}

	keepActiveIds(gameIds: readonly string[]) {
		return [...new Set(gameIds)].filter(
			gameId => this.gamesById.get(gameId)?.isActive
		);
	}
}

export function toCatalogMatch(gameIds: readonly string[]): LibraryGameMatch {
	const [gameId, ...others] = gameIds;
	if (!gameId) return { status: "not_found" };
	if (others.length > 0)
		return { status: "ambiguous", candidateIds: [...gameIds] };
	return { status: "found", gameId, created: false };
}
