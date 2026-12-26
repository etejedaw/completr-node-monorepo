import { computed, signal } from "@angular/core";

import { type OwnTagGame } from "../../core/services/mood-tags.model";
import { SMALL_GRID_PAGE_SIZE } from "../constants/page-sizes";
import { gameArtUrl } from "./game-art";
import { injectLatestLoader } from "./inject-latest-loader";
import {
	type TagGamesPagerOptions,
	type TagGamesSlice,
	type TagGamesStatus
} from "./inject-tag-games-pager.model";

const HERO_POSTERS = 8;

function appendNewGames<Game extends OwnTagGame>(
	current: readonly Game[],
	next: readonly Game[]
) {
	const known = new Set(current.map(game => game.id));
	return [...current, ...next.filter(game => !known.has(game.id))];
}

export function injectTagGamesPager<
	Game extends OwnTagGame,
	Page extends TagGamesSlice<Game>,
	Key = string
>(options: TagGamesPagerOptions<Game, Page, Key>) {
	const firstPage = injectLatestLoader();
	const nextPage = injectLatestLoader();
	const status = signal<TagGamesStatus>("loading");
	const games = signal<readonly Game[]>([]);
	const total = signal(0);
	const loadingMore = signal(false);
	const loadMoreFailed = signal(false);
	const hasMore = computed(() => games().length < total());
	const heroPosters = computed(() =>
		games()
			.slice(0, HERO_POSTERS)
			.map(game => ({
				src: gameArtUrl(game, "portrait"),
				title: game.title
			}))
	);
	let openedKey: Key | undefined;

	const close = () => {
		firstPage.cancel();
		nextPage.cancel();
	};

	const open = (key: Key) => {
		openedKey = key;
		close();
		status.set("loading");
		games.set([]);
		total.set(0);
		loadingMore.set(false);
		loadMoreFailed.set(false);
		firstPage.load(
			options.fetch(key, { limit: SMALL_GRID_PAGE_SIZE, offset: 0 }),
			{
				next: page => {
					games.set(page.games);
					total.set(page.total);
					status.set("ready");
					options.onOpened?.(page);
				},
				error: error => {
					status.set("error");
					options.onFailed?.(error);
				}
			}
		);
	};

	const reload = () => {
		if (openedKey !== undefined) open(openedKey);
	};

	const loadMore = () => {
		if (openedKey === undefined || loadingMore()) return;
		if (status() !== "ready" || !hasMore()) return;
		loadingMore.set(true);
		loadMoreFailed.set(false);
		nextPage.load(
			options.fetch(openedKey, {
				limit: SMALL_GRID_PAGE_SIZE,
				offset: games().length
			}),
			{
				next: page => {
					const loaded = appendNewGames(games(), page.games);
					games.set(loaded);
					total.set(
						page.games.length === 0 ? loaded.length : page.total
					);
					loadingMore.set(false);
				},
				error: () => {
					loadingMore.set(false);
					loadMoreFailed.set(true);
				}
			}
		);
	};

	return {
		status: status.asReadonly(),
		games: games.asReadonly(),
		total: total.asReadonly(),
		heroPosters,
		loadingMore: loadingMore.asReadonly(),
		loadMoreFailed: loadMoreFailed.asReadonly(),
		open,
		close,
		reload,
		loadMore
	};
}
