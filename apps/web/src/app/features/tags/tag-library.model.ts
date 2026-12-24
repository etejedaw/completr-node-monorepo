import { type BacklogEntry, type GameShelfEntry } from "../../core/models";

export interface TagLibraryGame {
	id: string;
	title: string;
	coverUrl?: string;
	backgroundUrl?: string;
	moodTags: readonly string[];
}

export interface TagLibraryPage {
	games: TagLibraryGame[];
	hasMore: boolean;
}

export interface BacklogPageResponse {
	data: { backlog: BacklogEntry[]; total: number };
}

export interface ShelfPageResponse {
	data: { gameShelf: GameShelfEntry[]; total: number };
}
