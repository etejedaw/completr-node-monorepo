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
import { LibraryImportsNoticeService } from "../../../core/services/library-imports-notice";
import { ToastService } from "../../../core/services/toast";
import {
	isImportAlreadyActive,
	isRejectedImportFile,
	libraryImportErrorMessage
} from "../../../core/utils/library-import-error-message";
import { UiAlert, UiButton } from "../../../shared/ui";
import { ImportActivityPanel } from "./components/import-activity-panel";
import { ImportHistoryPanel } from "./components/import-history-panel";
import { ImportUploadPanel } from "./components/import-upload-panel";
import { injectLatestImportTracker } from "./import-tracker";
import { injectImportWishlistSync } from "./import-wishlist-sync";

@Component({
	selector: "app-settings-import",
	imports: [
		ImportActivityPanel,
		ImportHistoryPanel,
		ImportUploadPanel,
		UiAlert,
		UiButton
	],
	templateUrl: "./settings-import.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsImport implements OnInit {
	private readonly importsService = inject(LibraryImportsService);
	private readonly notice = inject(LibraryImportsNoticeService);
	private readonly toast = inject(ToastService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly injector = inject(Injector);

	protected readonly tracker = injectLatestImportTracker();
	protected readonly latestImport = this.tracker.current;
	protected readonly activity = computed(() => {
		const latest = this.latestImport();
		if (!latest || latest.status === "undone") return null;
		return this.tracker.isActive() || this.notice.isPending(latest.id)
			? latest
			: null;
	});

	protected readonly chosenType = signal<LibraryImportType | null>(null);
	protected readonly type = computed(
		() => this.chosenType() ?? this.latestImport()?.type ?? "library"
	);
	protected readonly space = computed(
		() => this.tracker.spaces()?.[this.type()] ?? null
	);
	protected readonly file = signal<File | null>(null);
	protected readonly isPublic = signal(true);
	protected readonly uploadError = signal<string | null>(null);
	protected readonly uploading = signal(false);

	private readonly activityPanel = viewChild<
		ImportActivityPanel,
		ElementRef<HTMLElement>
	>(ImportActivityPanel, { read: ElementRef });
	private readonly uploadPanel = viewChild.required<
		ImportUploadPanel,
		ElementRef<HTMLElement>
	>(ImportUploadPanel, { read: ElementRef });

	constructor() {
		injectImportWishlistSync(this.latestImport);
		effect(() => {
			const latest = this.latestImport();
			if (latest?.status !== "undone") return;
			untracked(() => this.notice.forget(latest.id));
		});
	}

	ngOnInit() {
		this.tracker.load();
		const pendingUpload = this.importsService.pendingUpload();
		if (pendingUpload) this.followUpload(pendingUpload);
	}

	protected chooseFile(file: File | null) {
		this.chosenType.set(this.type());
		this.file.set(file);
	}

	protected upload() {
		const file = this.file();
		if (!file || this.uploading() || this.tracker.isActive()) return;
		this.followUpload(
			this.importsService.upload({
				file,
				type: this.type(),
				isPublic: this.isPublic()
			})
		);
	}

	protected dismissNotice(libraryImport: LibraryImport) {
		this.notice.forget(libraryImport.id);
		this.uploadPanel().nativeElement.focus();
	}

	private followUpload(upload: Observable<LibraryImport>) {
		this.uploading.set(true);
		this.uploadError.set(null);
		upload.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
			next: queued => {
				this.uploading.set(false);
				this.file.set(null);
				this.chosenType.set(null);
				this.tracker.replace(queued);
				this.focusActivity();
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
			if (message) this.toast.info(message);
			this.tracker.load();
			return;
		}
		if (isRejectedImportFile(error)) this.file.set(null);
		this.uploadError.set(message);
	}

	private focusActivity() {
		afterNextRender(() => this.activityPanel()?.nativeElement.focus(), {
			injector: this.injector
		});
	}
}
