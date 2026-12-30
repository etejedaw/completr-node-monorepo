import { moveItemInArray } from "@angular/cdk/drag-drop";
import { HttpErrorResponse } from "@angular/common/http";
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
import {
	catchError,
	concatMap,
	debounceTime,
	distinctUntilChanged,
	EMPTY,
	Subject,
	tap
} from "rxjs";

import { type QueueEntry } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { DialogService } from "../../../core/services/dialog";
import { FavoritesService } from "../../../core/services/favorites";
import { QueueService } from "../../../core/services/queue";
import { ToastService } from "../../../core/services/toast";
import { isToastedByErrorInterceptor } from "../../../core/utils/toasted-error-statuses";
import { LibraryHero } from "../../../shared/components/library-hero/library-hero";
import { MyTagFilter } from "../../../shared/components/my-tag-filter/my-tag-filter";
import { PremiumOnly } from "../../../shared/directives/premium-only";
import {
	UiButton,
	UiDatePicker,
	UiDialog,
	UiEmptyState,
	UiFieldLabel,
	UiPremiumBadge
} from "../../../shared/ui";
import { arrangeIntoFullOrder } from "../../../shared/utils/full-order";
import { gameArtUrl } from "../../../shared/utils/game-art";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { injectMyTagFilter } from "../../../shared/utils/inject-my-tag-filter";
import { injectOwnListPager } from "../../../shared/utils/inject-own-list-pager";
import { injectToggleAction } from "../../../shared/utils/inject-toggle-action";
import { PendingRemovals } from "../../../shared/utils/pending-removals";
import { BacklogService } from "../../backlog/backlog";
import { CompilationPromptActions } from "../../backlog/compilation-prompts/compilation-prompt-actions";
import { CompilationPrompts } from "../../backlog/compilation-prompts/compilation-prompts";
import { QueueAddModal } from "../queue-add-modal/queue-add-modal";
import { type QueueAddModalData } from "../queue-add-modal/queue-add-modal.model";
import { QueueBrowser } from "../queue-browser/queue-browser";
import { type QueueEntryMove } from "../queue-browser/queue-browser.model";
import { type QueueSort, type QueueStatusChange } from "../queue-order";
import { type QueueWrite } from "./queue-view.model";

@Component({
	selector: "app-queue-view",
	imports: [
		LibraryHero,
		MyTagFilter,
		QueueBrowser,
		UiEmptyState,
		UiButton,
		UiDatePicker,
		UiDialog,
		UiPremiumBadge,
		PremiumOnly,
		UiFieldLabel
	],
	templateUrl: "./queue-view.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class QueueView implements OnInit {
	private readonly destroyRef = inject(DestroyRef);
	protected readonly queueLoader = injectLatestLoader();
	private readonly queueService = inject(QueueService);
	private readonly backlogService = inject(BacklogService);
	private readonly compilationPrompts = inject(CompilationPrompts);
	private readonly libraryChanged = inject(CompilationPromptActions)
		.libraryChanged;
	private readonly favoritesService = inject(FavoritesService);
	private readonly toast = inject(ToastService);
	private readonly favoriteToggle = injectToggleAction();
	private readonly dialogs = inject(DialogService);
	private readonly pendingRemovals = new PendingRemovals<QueueEntry>(
		entry => entry.backlog.id
	);
	private readonly queueWrites = new Subject<QueueWrite>();
	private pendingWrites = 0;

	protected readonly isPremium = inject(AuthService).isPremium;
	protected readonly favoriteGameIds = this.favoritesService.favoriteIds;
	protected readonly entries = signal<QueueEntry[]>([]);
	protected readonly isLoading = signal(true);
	protected readonly searchQuery = signal("");
	protected readonly tagFilter = injectMyTagFilter({
		changed: () => {
			this.offset.set(0);
			this.loadQueue();
		}
	});
	protected readonly isFiltered = computed(
		() => !!this.searchQuery().trim() || this.tagFilter.active()
	);
	protected readonly total = signal(0);
	private readonly pager = injectOwnListPager(() => this.loadQueue());
	protected readonly offset = this.pager.offset;
	protected readonly limit = this.pager.limit;
	protected readonly sortBy = signal<QueueSort>("manual");
	protected readonly savingOrder = signal(false);
	protected readonly movingToTop = signal(false);
	protected readonly updatingStatusIds = signal<Set<string>>(new Set());
	protected readonly pendingPlayEntry = signal<QueueEntry | null>(null);
	protected readonly pendingPlayStartedAt = signal<string>("");

	private today(): string {
		const now = new Date();
		const y = now.getFullYear();
		const m = String(now.getMonth() + 1).padStart(2, "0");
		const d = String(now.getDate()).padStart(2, "0");
		return `${y}-${m}-${d}`;
	}

	protected onOffsetChange(offset: number) {
		this.offset.set(offset);
		this.loadQueue();
	}

	protected readonly heroPosters = computed(() =>
		this.entries().map(entry => ({
			src: gameArtUrl(entry.backlog.game, "portrait"),
			title: entry.backlog.game.title
		}))
	);

	protected saveCurrentOrder(orderedEntries: QueueEntry[]) {
		if (this.sortBy() === "manual" || this.savingOrder()) return;
		this.savingOrder.set(true);
		this.entries.set(orderedEntries);
		const visibleOrder = this.serverOrder(orderedEntries);
		this.enqueueWrite({
			request: () =>
				this.queueService.updateOrder(ids =>
					arrangeIntoFullOrder(ids, visibleOrder)
				),
			saved: () => {
				this.sortBy.set("manual");
				this.savingOrder.set(false);
			},
			failed: () => this.savingOrder.set(false)
		});
	}

	private readonly searchSubject = new Subject<string>();

	ngOnInit() {
		this.queueWrites
			.pipe(concatMap(write => this.runWrite(write)))
			.subscribe();
		this.searchSubject
			.pipe(
				debounceTime(300),
				distinctUntilChanged(),
				takeUntilDestroyed(this.destroyRef)
			)
			.subscribe(() => {
				this.offset.set(0);
				this.loadQueue();
			});
		this.libraryChanged
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.loadQueue());
		this.favoritesService.ensureIdsLoaded().subscribe();
		this.loadQueue();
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
			this.loadQueue();
			return;
		}
		this.searchSubject.next(query);
	}

	protected clearSearchAndTags() {
		this.tagFilter.clearSilently();
		this.onSearch("");
	}

	protected openAddModal() {
		this.dialogs.open<QueueAddModalData>(QueueAddModal, {
			data: { onAdded: () => this.loadQueue() }
		});
	}

	protected requestStatusChange(
		entry: QueueEntry,
		status: QueueStatusChange
	) {
		if (status === "playing") {
			this.pendingPlayStartedAt.set(this.today());
			this.pendingPlayEntry.set(entry);
		}
	}

	protected onPendingPlayStartedAtChange(value: string) {
		this.pendingPlayStartedAt.set(value);
	}

	protected cancelPlayConfirmation() {
		this.pendingPlayEntry.set(null);
	}

	protected confirmPlay() {
		const entry = this.pendingPlayEntry();
		if (!entry) return;
		const startedAt = this.pendingPlayStartedAt() || null;
		this.pendingPlayEntry.set(null);
		this.applyStatusChange(entry, "playing", startedAt);
	}

	private applyStatusChange(
		entry: QueueEntry,
		status: QueueStatusChange,
		startedAt: string | null = null
	) {
		const backlogId = entry.backlog.id;
		if (this.updatingStatusIds().has(backlogId)) return;

		const updating = new Set(this.updatingStatusIds());
		updating.add(backlogId);
		this.updatingStatusIds.set(updating);

		const clearUpdating = () => {
			const next = new Set(this.updatingStatusIds());
			next.delete(backlogId);
			this.updatingStatusIds.set(next);
		};

		const payload: { status: string; startedAt?: string } = { status };
		if (startedAt) payload.startedAt = startedAt;

		this.backlogService.update(backlogId, payload).subscribe({
			next: ({ backlog, queueRemoved }) => {
				if (queueRemoved) {
					this.entries.set(
						this.entries().filter(e => e.backlog.id !== backlogId)
					);
					this.total.set(Math.max(0, this.total() - 1));
				}
				clearUpdating();
				this.compilationPrompts.runSaved({
					run: backlog,
					previousStatus: entry.backlog.status
				});
			},
			error: clearUpdating
		});
	}

	protected remove(entry: QueueEntry) {
		this.entries.set(this.pendingRemovals.hide(entry, this.entries()));
		this.total.set(Math.max(0, this.total() - 1));
		this.toast.pending({
			message: `Removed ${entry.backlog.game.title} from queue`,
			onCommit: () => {
				this.pendingRemovals.commit(entry);
				this.enqueueWrite({
					request: () =>
						this.queueService.removeByBacklogId(entry.backlog.id)
				});
			},
			onUndo: () => {
				this.entries.set(
					this.pendingRemovals.undo(entry, this.entries())
				);
				this.total.set(this.total() + 1);
			}
		});
	}

	protected moveUp(index: number) {
		if (index === 0) return;
		const list = [...this.entries()];
		[list[index - 1], list[index]] = [list[index], list[index - 1]];
		this.reorder(list, list[index - 1]);
	}

	protected moveDown(index: number) {
		if (index >= this.entries().length - 1) return;
		const list = [...this.entries()];
		[list[index], list[index + 1]] = [list[index + 1], list[index]];
		this.reorder(list, list[index + 1]);
	}

	protected moveToTop(entry: QueueEntry) {
		if (this.movingToTop()) return;
		this.movingToTop.set(true);
		this.enqueueWrite({
			request: () => this.queueService.moveToTop(entry.backlog.id),
			saved: () => {
				this.movingToTop.set(false);
				this.loadQueue();
			},
			failed: () => this.movingToTop.set(false)
		});
	}

	protected moveEntry({ fromIndex, toIndex }: QueueEntryMove) {
		const list = [...this.entries()];
		moveItemInArray(list, fromIndex, toIndex);
		this.reorder(list, list[toIndex]);
	}

	protected loadQueue() {
		this.isLoading.set(true);
		this.queueLoader.load(
			this.pager.fetch(page =>
				this.queueService.getMyQueuePaged({
					...page,
					search: this.searchQuery().trim() || undefined,
					mood_tags: this.tagFilter.param()
				})
			),
			{
				next: res => {
					const visible = this.pendingRemovals.withoutPending(
						res.data.queue
					);
					const hiddenCount = res.data.queue.length - visible.length;
					this.entries.set(visible);
					this.total.set(
						(res.data.total ?? res.data.queue.length) - hiddenCount
					);
					this.isLoading.set(false);
				},
				error: () => this.isLoading.set(false)
			}
		);
	}

	private reorder(list: QueueEntry[], moved: QueueEntry) {
		this.entries.set(list);
		const visibleOrder = this.serverOrder(list);
		this.enqueueWrite({
			request: () =>
				this.queueService.moveWithinVisible(
					moved.backlog.id,
					visibleOrder
				)
		});
	}

	private enqueueWrite(write: QueueWrite) {
		this.pendingWrites++;
		this.queueWrites.next(write);
	}

	private runWrite(write: QueueWrite) {
		return write.request().pipe(
			tap(updated => {
				this.pendingWrites--;
				if (this.pendingWrites === 0)
					this.entries.set(this.shownIn(updated));
				write.saved?.();
			}),
			catchError((error: unknown) => {
				this.pendingWrites--;
				write.failed?.();
				if (!(
					error instanceof HttpErrorResponse &&
					isToastedByErrorInterceptor(error.status)
				))
					this.toast.error("Couldn't update your queue.");
				if (this.pendingWrites === 0) this.loadQueue();
				return EMPTY;
			})
		);
	}

	private shownIn(queue: QueueEntry[]) {
		const shownIds = new Set(this.entries().map(entry => entry.backlog.id));
		return queue.filter(entry => shownIds.has(entry.backlog.id));
	}

	private serverOrder(visible: QueueEntry[]) {
		return this.pendingRemovals
			.withPending(visible)
			.map(entry => entry.backlog.id);
	}
}
