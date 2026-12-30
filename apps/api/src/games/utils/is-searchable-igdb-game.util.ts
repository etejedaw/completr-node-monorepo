import { type IgdbGame } from "../../igdb/igdb.interface";
import { SEARCHABLE_IGDB_GAME_TYPES } from "../games.constants";

export function isSearchableIgdbGame(game: IgdbGame): boolean {
	const gameType = game.game_type?.id;
	return gameType === undefined || SEARCHABLE_IGDB_GAME_TYPES.has(gameType);
}
