import { DatePipe } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	linkedSignal,
	signal,
	untracked
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { type LibraryImport } from "../../../../core/models";
import { LibraryImportsService } from "../../../../core/services/library-imports";
import { type LibraryImportsPage } from "../../../../core/services/library-imports.model";
import {
	UiBadge,
	UiLoadError,
	UiPagination,
	UiPlainEmptyState,
	UiSkeleton
} from "../../../../shared/ui";
import { injectLatestLoader } from "../../../../shared/utils/inject-latest-loader";
import { SettingsPanel } from "../../components/settings-panel";
import { IMPORT_COPY } from "../import-copy";
import {
	IMPORT_DATE_FORMAT,
	importGamesSummary,
	importStatusDisplay,
	isImportActive
} from "../import-display";
import { lastPageOffset } from "../import-page";

export const IMPORT_HISTORY_PAGE_SIZE = 10;

@Component({
	selector: "app-import-history-panel",
	imports: [
		DatePipe,
		RouterLink,
		SettingsPanel,
		UiBadge,
		UiLoadError,
		UiPagination,
		UiPlainEmptyState,
		UiSkeleton
	],
	templateUrl: "./import-history-panel.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportHistoryPanel {
	private readonly importsService = inject(LibraryImportsService);
	private readonly loader = injectLatestLoader();

	readonly latest = input.required<LibraryImport | null>();
	readonly ready = input.required<boolean>();

	protected readonly pageSize = IMPORT_HISTORY_PAGE_SIZE;
	protected readonly dateFormat = IMPORT_DATE_FORMAT;
	protected readonly skeletonRows = [0, 1, 2];

	protected readonly page = signal<LibraryImportsPage | null>(null);
	protected readonly isLoading = signal(false);
	protected readonly loadFailed = this.loader.failed;
	protected readonly offset = linkedSignal({
		source: () => this.latest()?.id,
		computation: () => 0
	});
	private readonly reloads = signal(0);

	protected readonly rows = computed(() =>
		(this.page()?.imports ?? []).map(listed => {
			const current = this.withLatestProgress(listed);
			return {
				id: current.id,
				date: current.completedAt ?? current.createdAt,
				label: IMPORT_COPY[current.type].label,
				icon: IMPORT_COPY[current.type].icon,
				status: importStatusDisplay(current.status),
				games: importGamesSummary(current)
			};
		})
	);

	private readonly latestKey = computed(() => {
		const latest = this.latest();
		if (!latest) return "none";
		return `${latest.id}|${isImportActive(latest) ? "active" : latest.status}`;
	});
	private readonly requestKey = computed(() =>
		this.ready()
			? [this.latestKey(), this.offset(), this.reloads()].join("|")
			: null
	);

	constructor() {
		effect(() => {
			if (this.requestKey() === null) return;
			untracked(() => this.loadPage());
		});
	}

	protected reload() {
		this.reloads.update(count => count + 1);
	}

	private withLatestProgress(listed: LibraryImport): LibraryImport {
		const latest = this.latest();
		return latest?.id === listed.id && isImportActive(listed)
			? latest
			: listed;
	}

	private loadPage() {
		this.isLoading.set(true);
		const offset = this.offset();
		this.loader.load(
			this.importsService.list({
				limit: IMPORT_HISTORY_PAGE_SIZE,
				offset
			}),
			{
				next: page => {
					this.isLoading.set(false);
					if (page.imports.length === 0 && offset > 0) {
						this.offset.set(
							lastPageOffset(page.total, IMPORT_HISTORY_PAGE_SIZE)
						);
						return;
					}
					this.page.set(page);
				},
				error: () => this.isLoading.set(false)
			}
		);
	}
}
