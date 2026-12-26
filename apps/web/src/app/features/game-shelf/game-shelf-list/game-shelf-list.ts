import { DatePipe } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	type OnInit,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { debounceTime, distinctUntilChanged, Subject } from "rxjs";

import { type BulkResult, type GameShelfEntry } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { DialogService } from "../../../core/services/dialog";
import { type ExportParams } from "../../../core/services/export";
import { FavoritesService } from "../../../core/services/favorites";
import { StorageService } from "../../../core/services/storage";
import { BulkActionBar } from "../../../shared/components/bulk-action-bar/bulk-action-bar";
import { type BulkAction } from "../../../shared/components/bulk-action-bar/bulk-action-bar.model";
import { CoverGrid } from "../../../shared/components/cover-grid/cover-grid";
import { ExportActions } from "../../../shared/components/export-actions/export-actions";
import { GameCoverCard } from "../../../shared/components/game-cover-card/game-cover-card";
import { GameTitleCell } from "../../../shared/components/game-title-cell/game-title-cell";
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
import {
	countByPlatform,
	matchesPlatform,
	PlatformFilter
} from "../../../shared/components/platform-filter/platform-filter";
import { ViewModeToggle } from "../../../shared/components/view-mode-toggle/view-mode-toggle";
import { type ViewModeOption } from "../../../shared/components/view-mode-toggle/view-mode-toggle.model";
import { PremiumOnly } from "../../../shared/directives/premium-only";
import { SelectionCell } from "../../../shared/directives/selection-cell";
import { type SelectionToggle } from "../../../shared/directives/selection-cell.model";
import { GameArtPipe } from "../../../shared/pipes/game-art";
import {
	UiBadge,
	UiButton,
	UiCheckbox,
	UiIconButton,
	UiPremiumBadge,
	UiTable
} from "../../../shared/ui";
import { uniqueGameIds } from "../../../shared/utils/backlog-eligibility";
import { countOf } from "../../../shared/utils/bulk-feedback";
import { injectBulkRemoval } from "../../../shared/utils/bulk-removal";
import { injectBulkRunner } from "../../../shared/utils/bulk-runner";
import { gameArtUrl } from "../../../shared/utils/game-art";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { injectMyTagFilter } from "../../../shared/utils/inject-my-tag-filter";
import { injectOwnListPager } from "../../../shared/utils/inject-own-list-pager";
import { injectToggleAction } from "../../../shared/utils/inject-toggle-action";
import { injectRowSelection } from "../../../shared/utils/row-selection";
import { injectBacklogQuickAdd } from "../../backlog/backlog-quick-add";
import { WishlistService } from "../../wishlist/wishlist";
import { GameShelfService } from "../game-shelf";
import { GameShelfCalendar } from "../game-shelf-calendar/game-shelf-calendar";
import {
	GameShelfModal,
	type GameShelfModalResult
} from "../game-shelf-modal/game-shelf-modal";
import { type GameShelfModalData } from "../game-shelf-modal/game-shelf-modal.model";

type ShelfViewMode = "grid" | "table" | "calendar";

const VIEW_MODE_STORAGE_KEY = "completr.shelf.viewMode";
const SHELF_NOUN = { one: "game", other: "games" };

const VIEW_MODES: readonly ViewModeOption<ShelfViewMode>[] = [
	{ value: "grid", label: "Grid", icon: "grid_view" },
	{ value: "table", label: "Hardcore", icon: "table_rows" },
	{ value: "calendar", label: "Calendar", icon: "calendar_month" }
];

function readStoredViewMode(storage: StorageService): ShelfViewMode {
	const saved = storage.get(VIEW_MODE_STORAGE_KEY);
	return saved === "table" || saved === "calendar" ? saved : "grid";
}

@Component({
	selector: "app-game-shelf-list",
	imports: [
		BulkActionBar,
		ExportActions,
		SelectionCell,
		UiCheckbox,
		ViewModeToggle,
		DatePipe,
		UiBadge,
		UiButton,
		UiIconButton,
		UiTable,
		GameCoverCard,
		GameTitleCell,
		GameShelfCalendar,
		CoverGrid,
		LibraryHero,
		LibraryPage,
		LibraryPageContent,
		LibraryPageEmptyAction,
		LibraryPageToolbar,
		MyTagFilter,
		PlatformFilter,
		PremiumOnly,
		UiPremiumBadge,
		PageSearch,
		GameArtPipe
	],
	templateUrl: "./game-shelf-list.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameShelfList implements OnInit {
	private readonly destroyRef = inject(DestroyRef);
	private readonly storage = inject(StorageService);
	private readonly shelfLoader = injectLatestLoader();
	private readonly shelfService = inject(GameShelfService);
	private readonly favoritesService = inject(FavoritesService);
	private readonly wishlistService = inject(WishlistService);
	private readonly wishlistToggle = injectToggleAction();
	private readonly favoriteToggle = injectToggleAction();
	private readonly dialogs = inject(DialogService);
	protected readonly isPremium = inject(AuthService).isPremium;
	protected readonly openBacklogQuickAdd = injectBacklogQuickAdd(() =>
		this.loadShelf()
	);
	protected readonly viewModes = VIEW_MODES;

	protected readonly allEntries = signal<GameShelfEntry[]>([]);
	protected readonly isLoading = signal(true);
	protected readonly searchQuery = signal("");
	protected readonly selectedPlatform = signal("");
	protected readonly tagFilter = injectMyTagFilter({
		changed: () => {
			this.offset.set(0);
			this.loadShelf();
		}
	});
	protected readonly exportParams = computed<ExportParams>(() => ({
		search: this.searchQuery().trim() || undefined,
		platform: this.selectedPlatform() || undefined,
		mood_tags: this.tagFilter.param()
	}));
	protected readonly total = signal(0);
	private readonly pager = injectOwnListPager(() => this.loadShelf());
	protected readonly offset = this.pager.offset;
	protected readonly limit = this.pager.limit;
	protected readonly tableColumns = [
		"Title",
		"Platform",
		"Edition",
		"Acquired"
	];
	protected readonly viewMode = signal<ShelfViewMode>(
		readStoredViewMode(this.storage)
	);

	protected readonly platformCounts = computed(() =>
		countByPlatform(this.allEntries(), entry => entry.platform)
	);
	protected readonly entries = computed(() =>
		this.allEntries().filter(entry =>
			matchesPlatform(entry.platform, this.selectedPlatform())
		)
	);
	protected readonly selection = injectRowSelection(
		this.entries,
		entry => entry.id
	);
	protected readonly bulkRunner = injectBulkRunner(this.selection);
	private readonly bulkRemoval = injectBulkRemoval<GameShelfEntry>({
		rows: this.allEntries,
		total: this.total,
		selection: this.selection,
		keyOf: entry => entry.id,
		requestIdOf: entry => entry.id,
		request: ids => this.shelfService.bulk("delete", { ids }),
		pendingMessage: count =>
			`${countOf(count, SHELF_NOUN)} removed from your shelf`,
		failureMessage: "Couldn't remove the selected games. Try again."
	});
	protected readonly bulkNoun = SHELF_NOUN;
	private readonly selectedGameIds = computed(() =>
		uniqueGameIds(this.selection.selectedRows())
	);
	private readonly favoriteEligible = computed(() => {
		const favorites = this.favoritesService.favoriteIds();
		return this.selectedGameIds().filter(id => !favorites.has(id));
	});
	private readonly unfavoriteEligible = computed(() => {
		const favorites = this.favoritesService.favoriteIds();
		return this.selectedGameIds().filter(id => favorites.has(id));
	});
	protected readonly bulkActions = computed<BulkAction[]>(() => {
		const allFavorites =
			this.selectedGameIds().length > 0 &&
			this.favoriteEligible().length === 0;
		const unfavorite: BulkAction = {
			id: "unfavorite",
			label: "Unfavorite",
			icon: "heart_broken",
			eligibleCount: this.unfavoriteEligible().length,
			tone: "default"
		};
		const remove: BulkAction = {
			id: "remove",
			label: "Remove from shelf",
			icon: "delete",
			eligibleCount: this.selection.count(),
			tone: "danger"
		};
		if (allFavorites) return [unfavorite, remove];
		const favorite: BulkAction = {
			id: "favorite",
			label: "Favorite",
			icon: "favorite",
			eligibleCount: this.favoriteEligible().length,
			tone: "default"
		};
		return this.unfavoriteEligible().length > 0
			? [favorite, { ...unfavorite, overflow: true }, remove]
			: [favorite, remove];
	});
	protected readonly pageState = computed<LibraryPageState>(() => {
		if (this.isLoading()) return "loading";
		if (this.shelfLoader.failed()) return "error";
		if (this.entries().length > 0) return "ready";
		return this.searchQuery().trim() ||
			this.selectedPlatform() ||
			this.tagFilter.active()
			? "no-matches"
			: "empty";
	});
	protected readonly heroPosters = computed(() =>
		this.allEntries().map(entry => ({
			src: gameArtUrl(entry.game, "portrait"),
			title: entry.game.title
		}))
	);

	constructor() {
		effect(() => this.storage.set(VIEW_MODE_STORAGE_KEY, this.viewMode()));
	}

	protected setViewMode(mode: ShelfViewMode) {
		this.selection.clear();
		this.viewMode.set(mode);
	}

	protected toggleSelection(entry: GameShelfEntry, toggle: SelectionToggle) {
		if (toggle.range) this.selection.toggleRange(entry.id);
		else this.selection.toggle(entry.id);
	}

	protected runBulkAction(id: string) {
		if (this.bulkRunner.busy()) return;
		if (id === "remove") {
			this.bulkRemoval.remove(this.selection.selectedRows());
			return;
		}
		const action = id === "favorite" ? "add" : "remove";
		const gameIds =
			action === "add"
				? this.favoriteEligible()
				: this.unfavoriteEligible();
		if (gameIds.length === 0) return;
		this.bulkRunner.run<BulkResult>({
			request: this.favoritesService.bulk(action, { gameIds }),
			applied: () => undefined,
			successMessage: count =>
				`${countOf(count, SHELF_NOUN)} ${action === "add" ? "added to" : "removed from"} favorites`,
			partialVerb: action === "add" ? "added" : "removed",
			failureMessage: "Couldn't update your favorites. Try again.",
			rowIdsOf: ids => this.rowIdsForGames(ids)
		});
	}

	private rowIdsForGames(gameIds: readonly string[]): string[] {
		const games = new Set(gameIds);
		return this.selection
			.selectedRows()
			.filter(entry => games.has(entry.game.id))
			.map(entry => entry.id);
	}

	private readonly searchSubject = new Subject<string>();

	ngOnInit() {
		this.searchSubject
			.pipe(
				debounceTime(300),
				distinctUntilChanged(),
				takeUntilDestroyed(this.destroyRef)
			)
			.subscribe(() => {
				this.offset.set(0);
				this.loadShelf();
			});
		this.favoritesService.ensureIdsLoaded().subscribe();
		this.wishlistService.ensureIdsLoaded().subscribe();
		this.loadShelf();
	}

	protected isInWishlist(gameId: string): boolean {
		return this.wishlistService.isInWishlist(gameId);
	}

	protected toggleWishlist(gameId: string) {
		this.wishlistToggle.run({
			key: gameId,
			request: this.wishlistService.toggle(gameId),
			failureMessage: "Couldn't update Want to Get. Try again."
		});
	}

	protected isFavorite(gameId: string): boolean {
		return this.favoritesService.isFavorite(gameId);
	}

	protected toggleFavorite(gameId: string) {
		this.favoriteToggle.run({
			key: gameId,
			request: this.favoritesService.toggle(gameId),
			failureMessage: "Couldn't update your favorites. Try again."
		});
	}

	protected onSearch(query: string) {
		this.searchQuery.set(query);
		if (!query.trim()) {
			this.offset.set(0);
			this.loadShelf();
			return;
		}
		this.searchSubject.next(query);
	}

	protected clearSearchAndFilter() {
		this.searchQuery.set("");
		this.selectedPlatform.set("");
		this.tagFilter.clearSilently();
		this.offset.set(0);
		this.loadShelf();
	}

	protected openCreate() {
		this.openModal(null);
	}

	protected openEdit(entry: GameShelfEntry) {
		this.openModal(entry);
	}

	private openModal(entry: GameShelfEntry | null) {
		const ref = this.dialogs.open<GameShelfModalData, GameShelfModalResult>(
			GameShelfModal,
			{ data: { entry, preselectedGame: null } }
		);
		ref.afterClosed.subscribe(result => {
			if (result === "saved") this.loadShelf();
		});
	}

	protected onOffsetChange(offset: number) {
		this.offset.set(offset);
		this.loadShelf();
	}

	protected loadShelf() {
		this.isLoading.set(true);
		this.shelfLoader.load(
			this.pager.fetch(page =>
				this.shelfService.getMyShelf({
					...page,
					search: this.searchQuery().trim() || undefined,
					mood_tags: this.tagFilter.param()
				})
			),
			{
				next: res => {
					this.allEntries.set(
						this.bulkRemoval.withoutPending(res.data.gameShelf)
					);
					this.total.set(res.data.total);
					this.isLoading.set(false);
				},
				error: () => this.isLoading.set(false)
			}
		);
	}
}
