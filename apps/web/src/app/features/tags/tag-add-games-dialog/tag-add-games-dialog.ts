import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	output,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { debounceTime, distinctUntilChanged, Subject } from "rxjs";

import { MoodTagsService } from "../../../core/services/mood-tags";
import { type AddTagGamesResult } from "../../../core/services/mood-tags.model";
import { GamePoster } from "../../../shared/components/game-poster/game-poster";
import { GameArtPipe } from "../../../shared/pipes/game-art";
import {
	UiAlert,
	UiBadge,
	UiButton,
	UiCheckbox,
	UiDialog,
	UiLoadError,
	UiPlainEmptyState,
	UiSearchBar,
	UiSkeleton
} from "../../../shared/ui";
import { isToastedByInterceptor } from "../../../shared/utils/bulk-feedback";
import { isNotFound } from "../../../shared/utils/http-failure";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { tagCode } from "../../../shared/utils/tag-code";
import { type CodedTag } from "../../../shared/utils/tag-code.model";
import { TagLibraryService } from "../tag-library";
import { type TagLibraryGame } from "../tag-library.model";
import { type TagLibraryStatus } from "./tag-add-games-dialog.model";

const SEARCH_DEBOUNCE_MS = 250;
const MAX_SELECTED_GAMES = 100;
const SKELETON_ROWS = [0, 1, 2, 3, 4];

@Component({
	selector: "app-tag-add-games-dialog",
	imports: [
		GameArtPipe,
		GamePoster,
		UiAlert,
		UiBadge,
		UiButton,
		UiCheckbox,
		UiDialog,
		UiLoadError,
		UiPlainEmptyState,
		UiSearchBar,
		UiSkeleton
	],
	templateUrl: "./tag-add-games-dialog.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagAddGamesDialog {
	readonly tag = input.required<CodedTag>();

	readonly added = output<AddTagGamesResult>();
	readonly tagMissing = output<void>();
	readonly closed = output<void>();

	private readonly moodTagsService = inject(MoodTagsService);
	private readonly library = inject(TagLibraryService);
	private readonly firstPage = injectLatestLoader();
	private readonly nextPage = injectLatestLoader();
	private readonly submission = injectLatestLoader();
	private readonly searches = new Subject<string>();
	private readonly searchedQuery = signal("");
	private readonly loadedPages = signal(0);

	protected readonly skeletonRows = SKELETON_ROWS;
	protected readonly maxSelected = MAX_SELECTED_GAMES;
	protected readonly query = signal("");
	protected readonly status = signal<TagLibraryStatus>("loading");
	protected readonly games = signal<readonly TagLibraryGame[]>([]);
	protected readonly hasMore = signal(false);
	protected readonly loadingMore = signal(false);
	protected readonly loadMoreFailed = this.nextPage.failed;
	protected readonly selectedIds = signal<ReadonlySet<string>>(new Set());
	protected readonly saving = signal(false);
	protected readonly saveFailed = signal(false);

	protected readonly heading = computed(
		() => `Add games to “${this.tag().tag}”`
	);
	protected readonly searching = computed(() => this.searchedQuery() !== "");
	protected readonly selectedCount = computed(() => this.selectedIds().size);
	protected readonly selectionFull = computed(
		() => this.selectedCount() >= MAX_SELECTED_GAMES
	);
	protected readonly submitLabel = computed(() => {
		const count = this.selectedCount();
		if (this.saving()) return "Adding…";
		if (count === 0) return "Add games";
		return `Add ${count} ${count === 1 ? "game" : "games"}`;
	});
	protected readonly taggedIds = computed(() => {
		const { tag, code } = this.tag();
		const codes = new Set([code, tagCode(tag)]);
		return new Set(
			this.games()
				.filter(game =>
					game.moodTags.some(
						own => own === tag || codes.has(tagCode(own))
					)
				)
				.map(game => game.id)
		);
	});

	constructor() {
		this.searches
			.pipe(
				debounceTime(SEARCH_DEBOUNCE_MS),
				distinctUntilChanged(),
				takeUntilDestroyed()
			)
			.subscribe(query => this.load(query));
		this.load("");
	}

	protected onQueryChange(query: string) {
		this.query.set(query);
		this.searches.next(query.trim());
	}

	protected reload() {
		this.load(this.query().trim());
	}

	protected loadMore() {
		if (this.loadingMore() || this.status() !== "ready" || !this.hasMore())
			return;
		this.loadingMore.set(true);
		this.nextPage.load(
			this.library.getPage(this.searchedQuery(), this.loadedPages()),
			{
				next: page => {
					const shown = new Set(this.games().map(game => game.id));
					this.games.update(games => [
						...games,
						...page.games.filter(game => !shown.has(game.id))
					]);
					this.loadedPages.update(count => count + 1);
					this.hasMore.set(page.hasMore);
					this.loadingMore.set(false);
				},
				error: () => this.loadingMore.set(false)
			}
		);
	}

	protected setSelected(gameId: string, selected: boolean) {
		if (this.saving() || (selected && this.selectionFull())) return;
		this.selectedIds.update(ids => {
			const next = new Set(ids);
			if (selected) next.add(gameId);
			else next.delete(gameId);
			return next;
		});
	}

	protected clearSelection() {
		this.selectedIds.set(new Set());
	}

	protected submit() {
		if (this.saving() || this.selectedCount() === 0) return;
		this.saving.set(true);
		this.saveFailed.set(false);
		this.submission.load(
			this.moodTagsService.addGamesToTag(this.tag().tag, [
				...this.selectedIds()
			]),
			{
				next: result => {
					this.saving.set(false);
					this.added.emit(result);
				},
				error: error => {
					this.saving.set(false);
					if (isNotFound(error)) this.tagMissing.emit();
					else this.saveFailed.set(!isToastedByInterceptor(error));
				}
			}
		);
	}

	protected close() {
		if (!this.saving()) this.closed.emit();
	}

	private load(query: string) {
		this.nextPage.cancel();
		this.loadingMore.set(false);
		this.searchedQuery.set(query);
		this.status.set("loading");
		this.firstPage.load(this.library.getPage(query, 0), {
			next: page => {
				this.games.set(page.games);
				this.loadedPages.set(1);
				this.hasMore.set(page.hasMore);
				this.status.set("ready");
			},
			error: () => this.status.set("error")
		});
	}
}
