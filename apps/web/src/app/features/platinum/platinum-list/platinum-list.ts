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

import { type PlatinumEntry } from "../../../core/models";
import { DialogService } from "../../../core/services/dialog";
import { type ExportParams } from "../../../core/services/export";
import { PlatinumService } from "../../../core/services/platinum";
import { StorageService } from "../../../core/services/storage";
import { ToastService } from "../../../core/services/toast";
import { BulkActionBar } from "../../../shared/components/bulk-action-bar/bulk-action-bar";
import { type BulkAction } from "../../../shared/components/bulk-action-bar/bulk-action-bar.model";
import { ExportActions } from "../../../shared/components/export-actions/export-actions";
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
import { UiButton } from "../../../shared/ui";
import { countOf } from "../../../shared/utils/bulk-feedback";
import { injectBulkRemoval } from "../../../shared/utils/bulk-removal";
import { gameArtUrl } from "../../../shared/utils/game-art";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { injectMyTagFilter } from "../../../shared/utils/inject-my-tag-filter";
import { injectOwnListPager } from "../../../shared/utils/inject-own-list-pager";
import { injectRowSelection } from "../../../shared/utils/row-selection";
import {
	PLATINUM_VIEW_MODES,
	PlatinumCollection,
	type PlatinumViewMode,
	readStoredPlatinumViewMode
} from "../components/platinum-collection/platinum-collection";
import { PlatinumDialog } from "../platinum-dialog/platinum-dialog";
import {
	type PlatinumDialogData,
	type PlatinumDialogResult
} from "../platinum-dialog/platinum-dialog.model";

const VIEW_MODE_STORAGE_KEY = "completr.platinums.viewMode";
const PLATINUM_NOUN = { one: "platinum", other: "platinums" };

@Component({
	selector: "app-platinum-list",
	imports: [
		BulkActionBar,
		ExportActions,
		LibraryHero,
		LibraryPage,
		LibraryPageContent,
		LibraryPageEmptyAction,
		LibraryPageToolbar,
		MyTagFilter,
		PlatformFilter,
		PlatinumCollection,
		UiButton,
		ViewModeToggle,
		PageSearch
	],
	templateUrl: "./platinum-list.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class PlatinumList implements OnInit {
	private readonly platinumService = inject(PlatinumService);
	private readonly dialogs = inject(DialogService);
	private readonly toast = inject(ToastService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly storage = inject(StorageService);
	private readonly platinumsLoader = injectLatestLoader();

	protected readonly viewModes = PLATINUM_VIEW_MODES;
	protected readonly viewMode = signal<PlatinumViewMode>(
		readStoredPlatinumViewMode(this.storage, VIEW_MODE_STORAGE_KEY)
	);
	protected readonly allPlatinums = signal<PlatinumEntry[]>([]);
	protected readonly isLoading = signal(true);
	protected readonly searchQuery = signal("");
	protected readonly selectedPlatform = signal("");
	protected readonly tagFilter = injectMyTagFilter({
		changed: () => {
			this.offset.set(0);
			this.loadPlatinums();
		}
	});
	protected readonly exportParams = computed<ExportParams>(() => ({
		search: this.searchQuery().trim() || undefined,
		platform: this.selectedPlatform() || undefined,
		mood_tags: this.tagFilter.param()
	}));
	protected readonly total = signal(0);
	private readonly pager = injectOwnListPager(() => this.loadPlatinums());
	protected readonly offset = this.pager.offset;
	protected readonly limit = this.pager.limit;

	protected readonly platformCounts = computed(() =>
		countByPlatform(this.allPlatinums(), platinum => platinum.platform)
	);
	protected readonly platinums = computed(() =>
		this.allPlatinums().filter(platinum =>
			matchesPlatform(platinum.platform, this.selectedPlatform())
		)
	);
	protected readonly selection = injectRowSelection(
		this.platinums,
		platinum => platinum.id
	);
	private readonly bulkRemoval = injectBulkRemoval<PlatinumEntry>({
		rows: this.allPlatinums,
		total: this.total,
		selection: this.selection,
		keyOf: platinum => platinum.id,
		requestIdOf: platinum => platinum.game.id,
		request: gameIds => this.platinumService.bulk("delete", { gameIds }),
		pendingMessage: count => `${countOf(count, PLATINUM_NOUN)} removed`,
		failureMessage: "Couldn't remove the selected platinums. Try again."
	});
	protected readonly bulkNoun = PLATINUM_NOUN;
	protected readonly bulkActions = computed<BulkAction[]>(() => [
		{
			id: "remove",
			label: "Remove platinum",
			icon: "delete",
			eligibleCount: this.selection.count(),
			tone: "danger"
		}
	]);
	protected readonly pageState = computed<LibraryPageState>(() => {
		if (this.isLoading()) return "loading";
		if (this.platinumsLoader.failed()) return "error";
		if (this.platinums().length > 0) return "ready";
		return this.searchQuery().trim() ||
			this.selectedPlatform() ||
			this.tagFilter.active()
			? "no-matches"
			: "empty";
	});
	protected readonly heroPosters = computed(() =>
		this.allPlatinums().map(platinum => ({
			src: gameArtUrl(platinum.game, "portrait"),
			title: platinum.game.title
		}))
	);

	private readonly searchSubject = new Subject<string>();

	constructor() {
		effect(() => this.storage.set(VIEW_MODE_STORAGE_KEY, this.viewMode()));
	}

	protected setViewMode(mode: PlatinumViewMode) {
		this.selection.clear();
		this.viewMode.set(mode);
	}

	protected runBulkAction(id: string) {
		if (id === "remove")
			this.bulkRemoval.remove(this.selection.selectedRows());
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
				this.loadPlatinums();
			});
		this.loadPlatinums();
	}

	protected onSearch(query: string) {
		this.searchQuery.set(query);
		if (!query.trim()) {
			this.offset.set(0);
			this.loadPlatinums();
			return;
		}
		this.searchSubject.next(query);
	}

	protected clearSearchAndFilter() {
		this.searchQuery.set("");
		this.selectedPlatform.set("");
		this.tagFilter.clearSilently();
		this.offset.set(0);
		this.loadPlatinums();
	}

	protected onOffsetChange(offset: number) {
		this.offset.set(offset);
		this.loadPlatinums();
	}

	protected openAdd() {
		this.openDialog({});
	}

	protected openEdit(platinum: PlatinumEntry) {
		this.openDialog({
			game: { id: platinum.game.id, code: platinum.game.code }
		});
	}

	private openDialog(data: PlatinumDialogData) {
		const ref = this.dialogs.open<PlatinumDialogData, PlatinumDialogResult>(
			PlatinumDialog,
			{ data }
		);
		ref.afterClosed.subscribe(result => {
			if (!result) return;
			this.toast.success(
				result === "removed" ? "Platinum removed" : "Platinum saved"
			);
			this.loadPlatinums();
		});
	}

	protected loadPlatinums() {
		this.isLoading.set(true);
		this.platinumsLoader.load(
			this.pager.fetch(page =>
				this.platinumService.getMine({
					...page,
					search: this.searchQuery().trim() || undefined,
					mood_tags: this.tagFilter.param()
				})
			),
			{
				next: res => {
					this.allPlatinums.set(
						this.bulkRemoval.withoutPending(res.data.platinums)
					);
					this.total.set(res.data.total);
					this.isLoading.set(false);
				},
				error: () => this.isLoading.set(false)
			}
		);
	}
}
