import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	inject,
	type OnInit,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { debounceTime, distinctUntilChanged, Subject } from "rxjs";

import { AuthService } from "../../../core/services/auth";
import { ToastService } from "../../../core/services/toast";
import { AppearancePicker } from "../../../shared/components/appearance-picker/appearance-picker";
import { DialogDeleteAction } from "../../../shared/components/dialog-delete-action/dialog-delete-action";
import { LibraryHero } from "../../../shared/components/library-hero/library-hero";
import { LibraryToolbar } from "../../../shared/components/library-toolbar/library-toolbar";
import { PageSearch } from "../../../shared/components/page-search/page-search";
import { PremiumOnly } from "../../../shared/directives/premium-only";
import {
	UiAlert,
	UiButton,
	UiDialog,
	UiEmptyState,
	UiEyebrow,
	UiFieldLabel,
	UiFieldOptional,
	UiInput,
	UiNoMatches,
	UiOptionPicker,
	UiPagination,
	type UiPickerOption,
	UiPremiumBadge,
	UiSkeleton,
	UiSwitch,
	UiTextarea
} from "../../../shared/ui";
import { supportedAppearanceColor } from "../../../shared/utils/appearance";
import {
	isNotFound,
	reportHttpFailure
} from "../../../shared/utils/http-failure";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { injectOwnListPager } from "../../../shared/utils/inject-own-list-pager";
import { injectLibraryPosters } from "../library-posters";
import { SavedFiltersService } from "../saved-filters";
import { type SavedFilter } from "../saved-filters.model";
import { SavedViewCard } from "../saved-view-card/saved-view-card";

type SortMode =
	| "name_asc"
	| "name_desc"
	| "created_desc"
	| "created_asc"
	| "pinned"
	| "default";

function isFeatured(view: SavedFilter): boolean {
	return view.isDefault || view.showInBacklog;
}

const SORT_PICKER_OPTIONS: readonly (UiPickerOption & { value: SortMode })[] = [
	{ value: "name_asc", label: "Name (A–Z)", icon: "sort_by_alpha" },
	{ value: "name_desc", label: "Name (Z–A)", icon: "sort_by_alpha" },
	{ value: "created_desc", label: "Recently created", icon: "schedule" },
	{ value: "created_asc", label: "Oldest first", icon: "history" },
	{ value: "pinned", label: "Pinned first", icon: "push_pin" },
	{ value: "default", label: "Default first", icon: "star" }
];

@Component({
	selector: "app-saved-filters-view",
	imports: [
		UiAlert,
		UiFieldLabel,
		UiFieldOptional,
		RouterLink,
		LibraryHero,
		LibraryToolbar,
		UiOptionPicker,
		SavedViewCard,
		UiButton,
		UiEmptyState,
		UiEyebrow,
		UiNoMatches,
		UiPagination,
		UiPremiumBadge,
		UiSkeleton,
		UiTextarea,
		PremiumOnly,
		UiDialog,
		UiInput,
		UiSwitch,
		DialogDeleteAction,
		AppearancePicker,
		PageSearch
	],
	templateUrl: "./saved-filters-view.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavedFiltersView implements OnInit {
	private readonly destroyRef = inject(DestroyRef);
	private readonly filtersLoader = injectLatestLoader();
	private readonly savedFiltersService = inject(SavedFiltersService);
	private readonly toast = inject(ToastService);
	private readonly authService = inject(AuthService);

	protected readonly filters = signal<SavedFilter[]>([]);
	protected readonly isLoading = signal(true);
	protected readonly searchQuery = signal("");
	protected readonly isPremium = this.authService.isPremium;
	protected readonly total = signal(0);
	private readonly pager = injectOwnListPager(() => this.loadFilters());
	protected readonly offset = this.pager.offset;
	protected readonly limit = this.pager.limit;
	protected readonly sortPickerOptions = SORT_PICKER_OPTIONS;

	protected readonly heroPosters = injectLibraryPosters();
	protected readonly skeletonRange = Array.from({ length: 6 }, (_, i) => i);
	protected readonly frozen = signal(false);
	protected readonly sortMode = signal<SortMode>("name_asc");

	protected onOffsetChange(offset: number) {
		this.offset.set(offset);
		this.loadFilters();
	}

	protected readonly filteredFilters = computed(() => {
		const filters = [...this.filters()];
		const byName = (a: SavedFilter, b: SavedFilter) =>
			a.name.localeCompare(b.name);
		switch (this.sortMode()) {
			case "name_asc":
				return filters.sort(byName);
			case "name_desc":
				return filters.sort((a, b) => byName(b, a));
			case "created_desc":
				return filters.sort((a, b) =>
					b.createdAt.localeCompare(a.createdAt)
				);
			case "created_asc":
				return filters.sort((a, b) =>
					a.createdAt.localeCompare(b.createdAt)
				);
			case "pinned":
				return filters.sort(
					(a, b) =>
						Number(b.showInBacklog) - Number(a.showInBacklog) ||
						byName(a, b)
				);
			case "default":
				return filters.sort(
					(a, b) =>
						Number(b.isDefault) - Number(a.isDefault) ||
						byName(a, b)
				);
		}
	});

	protected readonly featuredViews = computed(() =>
		this.filteredFilters().filter(isFeatured)
	);
	protected readonly otherViews = computed(() =>
		this.filteredFilters().filter(view => !isFeatured(view))
	);

	private readonly searchSubject = new Subject<string>();

	protected onSearch(query: string) {
		this.searchQuery.set(query);
		this.searchSubject.next(query);
	}

	protected readonly showModal = signal(false);
	protected readonly editingFilter = signal<SavedFilter | null>(null);
	protected readonly editName = signal("");
	protected readonly editDescription = signal("");
	protected readonly editShowInBacklog = signal(true);
	protected readonly editIsDefault = signal(false);
	protected readonly editIcon = signal<string | null>(null);
	protected readonly editColor = signal<string | null>(null);
	protected readonly saving = signal(false);
	protected readonly deleting = signal(false);
	protected readonly showDuplicateModal = signal(false);
	protected readonly duplicatingFilter = signal<SavedFilter | null>(null);
	protected readonly duplicateName = signal("");
	protected readonly duplicating = signal(false);

	ngOnInit() {
		this.searchSubject
			.pipe(
				debounceTime(300),
				distinctUntilChanged(),
				takeUntilDestroyed(this.destroyRef)
			)
			.subscribe(() => {
				this.offset.set(0);
				this.loadFilters();
			});
		this.loadFilters();
	}

	private loadFilters() {
		this.isLoading.set(true);
		this.filtersLoader.load(
			this.pager.fetch(page =>
				this.savedFiltersService.getPaged({
					...page,
					search: this.searchQuery().trim() || undefined
				})
			),
			{
				next: res => {
					this.filters.set(res.data.savedFilters);
					this.total.set(
						res.data.total ?? res.data.savedFilters.length
					);
					this.frozen.set(res.data.frozen ?? false);
					this.isLoading.set(false);
				},
				error: (error: unknown) => {
					this.isLoading.set(false);
					reportHttpFailure(
						this.toast,
						error,
						"Couldn't load your views. Try again."
					);
				}
			}
		);
	}

	protected shareFilter(filter: SavedFilter) {
		const username = this.authService.user()?.username;
		if (!username) return;

		const params = new URLSearchParams();
		for (const [key, value] of Object.entries(filter.filters))
			if (value != null && value !== "") params.set(key, String(value));
		if (filter.sortBy) params.set("sort_by", filter.sortBy);
		if (filter.sortOrder) params.set("sort_order", filter.sortOrder);
		params.set("view_name", filter.name);
		if (filter.description) params.set("view_desc", filter.description);

		const url = `${window.location.origin}/user/${username}/backlog?${params.toString()}`;
		navigator.clipboard.writeText(url).then(
			() => {
				const visibility = this.authService.user()?.backlogVisibility;
				if (visibility === "friends")
					this.toast.warning(
						"Link copied. Your backlog is friends-only, so only your friends (signed in) can open it."
					);
				else if (visibility === "private")
					this.toast.warning(
						"Link copied, but your backlog is private, so no one else can open it."
					);
				else this.toast.success("Backlog link copied to clipboard.");
			},
			() => this.toast.error("Couldn't copy the link.")
		);
	}

	protected openDuplicate(filter: SavedFilter) {
		this.duplicatingFilter.set(filter);
		this.duplicateName.set(`${filter.name} (copy)`);
		this.showDuplicateModal.set(true);
	}

	protected closeDuplicateModal() {
		this.showDuplicateModal.set(false);
		this.duplicatingFilter.set(null);
	}

	protected confirmDuplicate() {
		const filter = this.duplicatingFilter();
		const name = this.duplicateName().trim();
		if (!filter || !name) return;

		this.duplicating.set(true);
		this.savedFiltersService
			.create({
				name,
				description: filter.description ?? undefined,
				filters: filter.filters,
				sortBy: filter.sortBy ?? undefined,
				sortOrder: filter.sortOrder ?? undefined,
				showInBacklog: filter.showInBacklog,
				enabledStats: filter.enabledStats
			})
			.subscribe({
				next: () => {
					this.duplicating.set(false);
					this.showDuplicateModal.set(false);
					this.duplicatingFilter.set(null);
					this.loadFilters();
				},
				error: (error: unknown) => {
					this.duplicating.set(false);
					this.handleWriteFailure(
						error,
						"Couldn't duplicate this view."
					);
				}
			});
	}

	protected openEdit(filter: SavedFilter) {
		this.editingFilter.set(filter);
		this.editName.set(filter.name);
		this.editDescription.set(filter.description ?? "");
		this.editShowInBacklog.set(filter.showInBacklog);
		this.editIsDefault.set(filter.isDefault);
		this.editIcon.set(filter.icon);
		this.editColor.set(supportedAppearanceColor(filter.color));
		this.showModal.set(true);
	}

	protected closeModal() {
		this.showModal.set(false);
		this.editingFilter.set(null);
	}

	protected saveEdit() {
		const filter = this.editingFilter();
		if (!filter) return;

		this.saving.set(true);
		this.savedFiltersService
			.update(filter.id, {
				name: this.editName(),
				description: this.editDescription().trim() || null,
				showInBacklog: this.editShowInBacklog(),
				isDefault: this.editIsDefault(),
				icon: this.editIcon(),
				color: this.editColor()
			})
			.subscribe({
				next: () => {
					this.saving.set(false);
					this.showModal.set(false);
					this.editingFilter.set(null);
					this.loadFilters();
				},
				error: (error: unknown) => {
					this.saving.set(false);
					this.handleWriteFailure(error, "Couldn't save this view.");
				}
			});
	}

	protected deleteFilter() {
		const filter = this.editingFilter();
		if (!filter) return;

		this.deleting.set(true);
		this.savedFiltersService.delete(filter.id).subscribe({
			next: () => {
				this.deleting.set(false);
				this.showModal.set(false);
				this.editingFilter.set(null);
				this.loadFilters();
			},
			error: (error: unknown) => {
				this.deleting.set(false);
				this.handleWriteFailure(error, "Couldn't delete this view.");
			}
		});
	}

	private handleWriteFailure(error: unknown, message: string) {
		if (isNotFound(error)) {
			this.toast.error("This view no longer exists.");
			this.showModal.set(false);
			this.showDuplicateModal.set(false);
			this.editingFilter.set(null);
			this.duplicatingFilter.set(null);
			this.loadFilters();
			return;
		}
		reportHttpFailure(this.toast, error, message);
	}
}
