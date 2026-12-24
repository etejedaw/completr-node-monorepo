import { computed, signal } from "@angular/core";

import { type OwnTagGame } from "../../core/services/mood-tags.model";
import { injectLatestLoader } from "../../shared/utils/inject-latest-loader";
import {
	type TagGamesPagerOptions,
	type TagGamesSlice,
	type TagGamesStatus
} from "./inject-tag-games-pager.model";

const PAGE_SIZE = 24;

function appendNewGames<Game extends OwnTagGame>(
	current: readonly Game[],
	next: readonly Game[]
) {
	const known = new Set(current.map(game => game.id));
	return [...current, ...next.filter(game => !known.has(game.id))];
}

export function injectTagGamesPager<
	Game extends OwnTagGame,
	Page extends TagGamesSlice<Game>
>(options: TagGamesPagerOptions<Game, Page>) {
	const firstPage = injectLatestLoader();
	const nextPage = injectLatestLoader();
	const status = signal<TagGamesStatus>("loading");
	const games = signal<readonly Game[]>([]);
	const total = signal(0);
	const loadingMore = signal(false);
	const loadMoreFailed = signal(false);
	const hasMore = computed(() => games().length < total());
	let openedKey = "";

	const close = () => {
		firstPage.cancel();
		nextPage.cancel();
	};

	const open = (key: string) => {
		openedKey = key;
		close();
		status.set("loading");
		games.set([]);
		total.set(0);
		loadingMore.set(false);
		loadMoreFailed.set(false);
		firstPage.load(options.fetch(key, { limit: PAGE_SIZE, offset: 0 }), {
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
		});
	};

	const reload = () => open(openedKey);

	const loadMore = () => {
		if (loadingMore() || status() !== "ready" || !hasMore()) return;
		loadingMore.set(true);
		loadMoreFailed.set(false);
		nextPage.load(
			options.fetch(openedKey, {
				limit: PAGE_SIZE,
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
		loadingMore: loadingMore.asReadonly(),
		loadMoreFailed: loadMoreFailed.asReadonly(),
		open,
		close,
		reload,
		loadMore
	};
}
