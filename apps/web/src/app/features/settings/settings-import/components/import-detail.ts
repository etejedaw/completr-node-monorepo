import { type HttpErrorResponse } from "@angular/common/http";
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	ElementRef,
	inject,
	Injector,
	input,
	type OnInit,
	signal,
	viewChild
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";

import { type LibraryImport } from "../../../../core/models";
import { LibraryImportsService } from "../../../../core/services/library-imports";
import { ToastService } from "../../../../core/services/toast";
import {
	isOutdatedImport,
	libraryImportErrorMessage
} from "../../../../core/utils/library-import-error-message";
import {
	UiButton,
	UiDialog,
	UiLoadError,
	UiPlainEmptyState,
	UiSkeleton
} from "../../../../shared/ui";
import { reportHttpFailure } from "../../../../shared/utils/http-failure";
import { IMPORT_COPY } from "../import-copy";
import { injectImportTracker } from "../import-tracker";
import { injectImportWishlistSync } from "../import-wishlist-sync";
import { type ImportUndoSummary } from "../settings-import.model";
import { ImportLogPanel } from "./import-log-panel";
import { ImportStatusPanel } from "./import-status-panel";
import { ImportSuggestions } from "./import-suggestions";

@Component({
	selector: "app-import-detail",
	imports: [
		ImportLogPanel,
		ImportStatusPanel,
		ImportSuggestions,
		RouterLink,
		UiButton,
		UiDialog,
		UiLoadError,
		UiPlainEmptyState,
		UiSkeleton
	],
	templateUrl: "./import-detail.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportDetail implements OnInit {
	private readonly importsService = inject(LibraryImportsService);
	private readonly toast = inject(ToastService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly injector = inject(Injector);

	readonly importId = input.required<string>();

	protected readonly tracker = injectImportTracker(() =>
		this.importsService.find(this.importId())
	);
	protected readonly libraryImport = this.tracker.current;

	protected readonly undoCopy = computed(
		() => IMPORT_COPY[this.libraryImport()?.type ?? "library"]
	);
	protected readonly retrying = signal(false);
	protected readonly undoing = signal(false);
	protected readonly downloading = signal(false);
	protected readonly confirmingUndo = signal(false);
	protected readonly undoSummary = signal<ImportUndoSummary | null>(null);

	protected readonly isBusy = computed(
		() => this.retrying() || this.undoing()
	);

	private readonly statusPanel = viewChild<
		ImportStatusPanel,
		ElementRef<HTMLElement>
	>(ImportStatusPanel, { read: ElementRef });

	constructor() {
		injectImportWishlistSync(this.libraryImport);
	}

	ngOnInit() {
		this.tracker.load();
	}

	protected retry(libraryImport: LibraryImport) {
		if (this.isBusy()) return;
		this.retrying.set(true);
		this.importsService
			.retry(libraryImport.id)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: queued => {
					this.retrying.set(false);
					this.tracker.replace(queued);
					this.focusStatus();
				},
				error: (error: HttpErrorResponse) => {
					this.retrying.set(false);
					this.reportFailure(
						error,
						"Could not retry the import. Please try again."
					);
				}
			});
	}

	protected askUndo() {
		if (this.isBusy()) return;
		this.confirmingUndo.set(true);
	}

	protected cancelUndo() {
		if (this.undoing()) return;
		this.confirmingUndo.set(false);
	}

	protected confirmUndo() {
		const libraryImport = this.libraryImport();
		if (!libraryImport || this.isBusy()) return;
		this.undoing.set(true);
		this.importsService
			.undo(libraryImport.id)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: ({ removed, kept, import: undone }) => {
					this.undoing.set(false);
					this.confirmingUndo.set(false);
					this.undoSummary.set({ removed, kept });
					this.tracker.replace(undone);
				},
				error: (error: HttpErrorResponse) => {
					this.undoing.set(false);
					if (isOutdatedImport(error)) this.confirmingUndo.set(false);
					this.reportFailure(
						error,
						"Could not undo the import. Please try again."
					);
				}
			});
	}

	protected downloadLog(libraryImport: LibraryImport) {
		if (this.downloading()) return;
		this.downloading.set(true);
		this.importsService
			.downloadLog(libraryImport.id)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: () => this.downloading.set(false),
				error: (error: HttpErrorResponse) => {
					this.downloading.set(false);
					reportHttpFailure(
						this.toast,
						error,
						"Could not download the log. Please try again."
					);
				}
			});
	}

	private reportFailure(error: HttpErrorResponse, fallback: string) {
		const message = libraryImportErrorMessage(error, fallback);
		if (message) this.toast.warning(message);
		if (isOutdatedImport(error)) this.tracker.load();
	}

	private focusStatus() {
		afterNextRender(() => this.statusPanel()?.nativeElement.focus(), {
			injector: this.injector
		});
	}
}
