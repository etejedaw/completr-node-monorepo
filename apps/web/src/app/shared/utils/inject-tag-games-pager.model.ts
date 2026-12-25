import { type Observable } from "rxjs";

import {
	type OwnTagGame,
	type TagGamesQuery
} from "../../core/services/mood-tags.model";

export type TagGamesStatus = "loading" | "ready" | "error";

export interface TagGamesSlice<Game extends OwnTagGame> {
	total: number;
	games: Game[];
}

export interface TagGamesPagerOptions<
	Game extends OwnTagGame,
	Page extends TagGamesSlice<Game>,
	Key = string
> {
	fetch: (key: Key, query: TagGamesQuery) => Observable<Page>;
	onOpened?: (page: Page) => void;
	onFailed?: (error: unknown) => void;
}
