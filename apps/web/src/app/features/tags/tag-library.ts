import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { forkJoin, map, type Observable } from "rxjs";

import { environment } from "../../../environments/environment";
import { type BacklogEntry, type GameShelfEntry } from "../../core/models";
import { buildHttpParams } from "../../core/utils/http-params";
import {
	type BacklogPageResponse,
	type ShelfPageResponse,
	type TagLibraryGame,
	type TagLibraryPage
} from "./tag-library.model";

export const TAG_LIBRARY_PAGE_SIZE = 50;
const SEARCH_MAX_LENGTH = 100;

function uniqueGamesByTitle(entries: (BacklogEntry | GameShelfEntry)[]) {
	const games = new Map<string, TagLibraryGame>();
	for (const { game, moodTags } of entries)
		games.set(game.id, {
			id: game.id,
			title: game.title,
			coverUrl: game.coverUrl,
			backgroundUrl: game.backgroundUrl,
			moodTags: moodTags ?? []
		});
	return [...games.values()].sort((a, b) => a.title.localeCompare(b.title));
}

@Injectable({ providedIn: "root" })
export class TagLibraryService {
	private readonly http = inject(HttpClient);
	private readonly baseUrl = `${environment.apiUrl}/users/me`;

	getPage(query: string, page: number): Observable<TagLibraryPage> {
		const params = {
			search: query.trim().slice(0, SEARCH_MAX_LENGTH),
			limit: TAG_LIBRARY_PAGE_SIZE,
			offset: page * TAG_LIBRARY_PAGE_SIZE
		};
		return forkJoin({
			runs: this.http.get<BacklogPageResponse>(
				`${this.baseUrl}/backlog`,
				{
					params: buildHttpParams({
						...params,
						sort_by: "title",
						sort_order: "asc"
					})
				}
			),
			copies: this.http.get<ShelfPageResponse>(
				`${this.baseUrl}/game-shelf`,
				{ params: buildHttpParams(params) }
			)
		}).pipe(
			map(({ runs, copies }) => ({
				games: uniqueGamesByTitle([
					...runs.data.backlog,
					...copies.data.gameShelf
				]),
				hasMore:
					Math.max(runs.data.total, copies.data.total) >
					params.offset + TAG_LIBRARY_PAGE_SIZE
			}))
		);
	}
}
