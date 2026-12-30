import { type HttpErrorResponse } from "@angular/common/http";
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	Injector,
	linkedSignal,
	type OnInit,
	signal,
	untracked,
	viewChild
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { type Observable } from "rxjs";

import {
	type LibraryImport,
	type LibraryImportType
} from "../../../core/models";
import { LibraryImportsService } from "../../../core/services/library-imports";
import { ToastService } from "../../../core/services/toast";
import {
	isImportAlreadyActive,
	isOutdatedImport,
	isRejectedImportFile,
	libraryImportErrorMessage
} from "../../../core/utils/library-import-error-message";
import {
	UiButton,
	UiDialog,
	UiLoadError,
	UiSkeleton
} from "../../../shared/ui";
import { reportHttpFailure } from "../../../shared/utils/http-failure";
import { WishlistService } from "../../wishlist/wishlist";
import { ImportLogPanel } from "./components/import-log-panel";
import { ImportStatusPanel } from "./components/import-status-panel";
import { ImportSuggestions } from "./components/import-suggestions";
import { ImportUploadPanel } from "./components/import-upload-panel";
import { IMPORT_COPY } from "./import-copy";
import { injectImportTracker } from "./import-tracker";
import { type ImportUndoSummary } from "./settings-import.model";

@Component({
	selector: "app-settings-import",
	imports: [
		ImportLogPanel,
		ImportStatusPanel,
		ImportSuggestions,
		ImportUploadPanel,
		UiButton,
		UiDialog,
		UiLoadError,
		UiSkeleton
	],
	templateUrl: "./settings-import.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsImport implements OnInit {
	private readonly importsService = inject(LibraryImportsService);
	private readonly wishlistService = inject(WishlistService);
	private readonly toast = inject(ToastService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly injector = inject(Injector);

	protected readonly tracker = injectImportTracker();
	protected readonly libraryImport = this.tracker.current;

	private readonly latestType = computed<LibraryImportType>(
		() => this.libraryImport()?.type ?? "library"
	);
	private readonly wishlistChanges = computed(() => {
		const current = this.libraryImport();
		return current?.type === "wishlist"
			? `${current.id}|${current.status}|${current.counts.added}`
			: null;
	});
	protected readonly undoCopy = computed(
		() => IMPORT_COPY[this.latestType()]
	);
	protected readonly type = linkedSignal(() => this.latestType());
	protected readonly space = computed(
		() => this.tracker.spaces()?.[this.type()] ?? null
	);
	protected readonly file = signal<File | null>(null);
	protected readonly isPublic = signal(true);
	protected readonly uploadError = signal<string | null>(null);
	protected readonly uploading = signal(false);
	protected readonly retrying = signal(false);
	protected readonly undoing = signal(false);
	protected readonly downloading = signal(false);
	protected readonly confirmingUndo = signal(false);
	protected readonly undoSummary = signal<ImportUndoSummary | null>(null);
	protected readonly anotherFileRequested = signal(false);

	protected readonly isBusy = computed(
		() => this.uploading() || this.retrying() || this.undoing()
	);
	protected readonly showsUpload = computed(() => {
		const status = this.libraryImport()?.status;
		return (
			status === undefined ||
			status === "undone" ||
			status === "failed" ||
			(status === "completed" && this.anotherFileRequested())
		);
	});

	private readonly statusPanel = viewChild<
		ImportStatusPanel,
		ElementRef<HTMLElement>
	>(ImportStatusPanel, { read: ElementRef });

	constructor() {
		effect(() => {
			if (this.wishlistChanges() === null) return;
			untracked(() => this.wishlistService.forgetLoadedIds());
		});
	}

	ngOnInit() {
		const pendingUpload = this.importsService.pendingUpload();
		if (!pendingUpload) {
			this.tracker.load();
			return;
		}
		this.tracker.showUploadOnly();
		this.followUpload(pendingUpload);
	}

	protected upload() {
		const file = this.file();
		if (!file || this.isBusy()) return;
		this.followUpload(
			this.importsService.upload({
				file,
				type: this.type(),
				isPublic: this.isPublic()
			})
		);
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
					this.anotherFileRequested.set(false);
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
					this.showUpdated(undone);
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

	protected toggleAnotherFile() {
		this.anotherFileRequested.update(requested => !requested);
	}

	protected showUpdated(libraryImport: LibraryImport) {
		this.tracker.replace(libraryImport);
		this.tracker.refreshQuietly();
	}

	private followUpload(upload: Observable<LibraryImport>) {
		this.uploading.set(true);
		this.uploadError.set(null);
		upload.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
			next: queued => {
				this.uploading.set(false);
				this.forgetUploadForm();
				this.undoSummary.set(null);
				this.tracker.replace(queued);
				this.focusStatus();
			},
			error: (error: HttpErrorResponse) => {
				this.uploading.set(false);
				this.handleUploadFailure(error);
			}
		});
	}

	private handleUploadFailure(error: HttpErrorResponse) {
		const message = libraryImportErrorMessage(
			error,
			"Could not upload your file. Check your connection, choose the file again and retry."
		);
		if (isImportAlreadyActive(error)) {
			this.forgetUploadForm();
			if (message) this.toast.info(message);
			this.tracker.load();
			return;
		}
		if (isRejectedImportFile(error)) this.file.set(null);
		this.uploadError.set(message);
		if (!this.tracker.spaces()) this.tracker.refreshQuietly();
	}

	private forgetUploadForm() {
		this.file.set(null);
		this.uploadError.set(null);
		this.anotherFileRequested.set(false);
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
