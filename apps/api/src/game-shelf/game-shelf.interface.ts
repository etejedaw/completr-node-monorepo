import { type Game } from "../games/game.model";

export interface ShelfUsage {
	used: number;
	limit: number | null;
}

export interface ImportedShelfCopy {
	key: string;
	gameId: string;
	addedAt: Date;
}

export interface ImportShelfCopiesInput {
	userId: string;
	platformId: string;
	isPublic: boolean;
	limit: number | null;
	copies: ImportedShelfCopy[];
}

export interface RankedShelfGame {
	game: Game;
	ratio: number;
}
