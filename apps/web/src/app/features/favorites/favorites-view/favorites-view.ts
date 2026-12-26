import {
	CdkDrag,
	type CdkDragDrop,
	CdkDropList,
	moveItemInArray
} from "@angular/cdk/drag-drop";
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	ElementRef,
	inject,
	Injector,
	type OnInit,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import {
	catchError,
	concatMap,
	debounceTime,
	distinctUntilChanged,
	EMPTY,
	Subject
} from "rxjs";

import { type FavoriteEntry } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { type ExportParams } from "../../../core/services/export";
import { FavoritesService } from "../../../core/services/favorites";
import { ToastService } from "../../../core/services/toast";
import { CoverGrid } from "../../../shared/components/cover-grid/cover-grid";
import { ExportActions } from "../../../shared/components/export-actions/export-actions";
import { GameCoverCard } from "../../../shared/components/game-cover-card/game-cover-card";
import { LibraryHero } from "../../../shared/components/library-hero/library-hero";
import {
	LibraryPage,
	type LibraryPageState
} from "../../../shared/components/library-page/library-page";
import {
	LibraryPageContent,
	LibraryPageEmptyAction,
	LibraryPageToolbar
} from "../../../shared/components/library-page/library-page-slots";
import { MyTagFilter } from "../../../shared/components/my-tag-filter/my-tag-filter";
import { PageSearch } from "../../../shared/components/page-search/page-search";
import { PremiumOnly } from "../../../shared/directives/premium-only";
import { UiButton, UiPremiumBadge } from "../../../shared/ui";
import { gameArtUrl } from "../../../shared/utils/game-art";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { injectMyTagFilter } from "../../../shared/utils/inject-my-tag-filter";
import { injectOwnListPager } from "../../../shared/utils/inject-own-list-pager";
import { injectBacklogQuickAdd } from "../../backlog/backlog-quick-add";
import { FavoriteReorderCard } from "../components/favorite-reorder-card/favorite-reorder-card";
import { type FavoriteReorderAction } from "../components/favorite-reorder-card/favorite-reorder-card.model";

@Component({
	selector: "app-favorites-view",
	imports: [
		ExportActions,
		RouterLink,
		CdkDrag,
		CdkDropList,
		CoverGrid,
		FavoriteReorderCard,
		GameCoverCard,
		LibraryHero,
		LibraryPage,
		LibraryPageContent,
		LibraryPageEmptyAction,
		LibraryPageToolbar,
		MyTagFilter,
		PremiumOnly,
		UiButton,
		UiPremiumBadge,
		PageSearch
	],
	templateUrl: "./favorites-view.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FavoritesView implements OnInit {
	private readonly destroyRef = inject(DestroyRef);
	private readonly favoritesLoader = injectLatestLoader();
	private readonly favoritesService = inject(FavoritesService);
	private readonly toast = inject(ToastService);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly injector = inject(Injector);
	protected readonly isPremium = inject(AuthService).isPremium;
	protected readonly openBacklogQuickAdd = injectBacklogQuickAdd(() =>
		this.loadFavorites()
	);

	protected readonly entries = signal<FavoriteEntry[]>([]);
	protected readonly isLoading = signal(true);
	protected readonly searchQuery = signal("");
	protected readonly tagFilter = injectMyTagFilter({
		changed: () => {
			this.reordering.set(false);
			this.offset.set(0);
			this.loadFavorites();
		}
	});
	protected readonly isFiltered = computed(
		() => !!this.searchQuery().trim() || this.tagFilter.active()
	);
	protected readonly exportParams = computed<ExportParams>(() => ({
		search: this.searchQuery().trim() || undefined,
		mood_tags: this.tagFilter.param()
	}));
	protected readonly total = signal(0);
	private readonly pager = injectOwnListPager(() => this.loadFavorites());
	protected readonly offset = this.pager.offset;
	protected readonly limit = this.pager.limit;
	protected readonly reordering = signal(false);
	protected readonly reorderAnnouncement = signal("");
	protected readonly canReorder = computed(
		() =>
			!this.isFiltered() &&
			this.offset() === 0 &&
			this.entries().length > 1 &&
			this.entries().length === this.total()
	);
	private readonly orderChanges = new Subject<string[]>();
	protected readonly pageState = computed<LibraryPageState>(() => {
		if (this.isLoading()) return "loading";
		if (this.favoritesLoader.failed()) return "error";
		if (this.entries().length > 0) return "ready";
		return this.isFiltered() ? "no-matches" : "empty";
	});
	protected readonly heroPosters = computed(() =>
		this.entries().map(entry => ({
			src: gameArtUrl(entry.game, "portrait"),
			title: entry.game.title
		}))
	);

	protected onOffsetChange(offset: number) {
		this.offset.set(offset);
		this.loadFavorites();
	}

	private readonly searchSubject = new Subject<string>();

	constructor() {
		this.orderChanges
			.pipe(
				concatMap(gameIds =>
					this.favoritesService.replaceFavorites(gameIds).pipe(
						catchError(() => {
							this.toast.error("Could not save the new order.");
							this.loadFavorites();
							return EMPTY;
						})
					)
				)
			)
			.subscribe();
	}

	ngOnInit() {
		this.searchSubject
			.pipe(
				debounceTime(300),
				distinctUntilChanged(),
				takeUntilDestroyed(this.destroyRef)
			)
			.subscribe(() => {
				this.offset.set(0);
				this.loadFavorites();
			});
		this.loadFavorites();
	}

	protected onSearch(query: string) {
		this.searchQuery.set(query);
		if (!query.trim()) {
			this.offset.set(0);
			this.loadFavorites();
			return;
		}
		this.searchSubject.next(query);
	}

	protected clearSearchAndTags() {
		this.tagFilter.clearSilently();
		this.onSearch("");
	}

	protected remove(entry: FavoriteEntry) {
		const snapshot = this.entries();
		const previousTotal = this.total();
		const restore = () => {
			this.entries.set(snapshot);
			this.total.set(previousTotal);
		};
		this.entries.set(
			this.renumber(snapshot.filter(e => e.id !== entry.id))
		);
		this.total.set(Math.max(0, previousTotal - 1));
		this.toast.pending({
			message: `Removed ${entry.game.title} from favorites`,
			onCommit: () =>
				this.favoritesService.removeFavorite(entry.game.id).subscribe({
					error: () => {
						restore();
						this.toast.error("Could not remove the favorite.");
					}
				}),
			onUndo: restore
		});
	}

	protected startReordering() {
		if (!this.canReorder()) return;
		this.reorderAnnouncement.set("");
		this.reordering.set(true);
	}

	protected finishReordering() {
		this.reordering.set(false);
	}

	protected onReorderAction(index: number, action: FavoriteReorderAction) {
		const target =
			action === "first"
				? 0
				: action === "earlier"
					? index - 1
					: index + 1;
		this.moveEntry(index, target, action);
	}

	protected onDrop(event: CdkDragDrop<FavoriteEntry[]>) {
		this.moveEntry(event.previousIndex, event.currentIndex);
	}

	private moveEntry(
		from: number,
		to: number,
		focusAction?: FavoriteReorderAction
	) {
		const current = this.entries();
		if (from === to || to < 0 || to >= current.length) return;
		const reordered = [...current];
		moveItemInArray(reordered, from, to);
		this.entries.set(this.renumber(reordered));
		const moved = reordered[to];
		this.reorderAnnouncement.set(
			`${moved.game.title} moved to position ${to + 1} of ${reordered.length}.`
		);
		if (focusAction) this.keepFocusOn(moved.game.id, focusAction);
		this.orderChanges.next(reordered.map(entry => entry.game.id));
	}

	private keepFocusOn(gameId: string, action: FavoriteReorderAction) {
		afterNextRender(
			() => {
				const card = this.host.nativeElement.querySelector(
					`[data-favorite-id="${gameId}"]`
				);
				const preferred = card?.querySelector<HTMLButtonElement>(
					`[data-reorder-action="${action}"]:not(:disabled)`
				);
				const fallback = card?.querySelector<HTMLButtonElement>(
					"[data-reorder-action]:not(:disabled)"
				);
				(preferred ?? fallback)?.focus();
			},
			{ injector: this.injector }
		);
	}

	private renumber(entries: FavoriteEntry[]): FavoriteEntry[] {
		return entries.map((entry, index) => ({
			...entry,
			position: this.offset() + index + 1
		}));
	}

	protected loadFavorites() {
		this.isLoading.set(true);
		this.favoritesLoader.load(
			this.pager.fetch(page =>
				this.favoritesService.load({
					...page,
					search: this.searchQuery().trim() || undefined,
					mood_tags: this.tagFilter.param()
				})
			),
			{
				next: res => {
					this.entries.set(res.data.favorites);
					this.total.set(res.data.total ?? res.data.favorites.length);
					if (!this.canReorder()) this.reordering.set(false);
					this.isLoading.set(false);
				},
				error: () => this.isLoading.set(false)
			}
		);
	}
}
