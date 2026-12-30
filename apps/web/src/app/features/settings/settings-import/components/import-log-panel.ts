import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	output,
	signal,
	untracked
} from "@angular/core";
import { RouterLink } from "@angular/router";

import {
	type LibraryImport,
	type LibraryImportRow,
	type LibraryImportRowResult
} from "../../../../core/models";
import { LibraryImportsService } from "../../../../core/services/library-imports";
import {
	type LibraryImportRowsPage,
	type ResolvedLibraryImportRow
} from "../../../../core/services/library-imports.model";
import { ToastService } from "../../../../core/services/toast";
import { GamePoster } from "../../../../shared/components/game-poster/game-poster";
import { GameArtPipe } from "../../../../shared/pipes/game-art";
import {
	UiBadge,
	UiButton,
	UiChipGroup,
	type UiChipOption,
	UiLoadError,
	UiPagination,
	UiSkeleton
} from "../../../../shared/ui";
import { isNotFound } from "../../../../shared/utils/http-failure";
import { injectLatestLoader } from "../../../../shared/utils/inject-latest-loader";
import { SettingsPanel } from "../../components/settings-panel";
import { IMPORT_COPY } from "../import-copy";
import {
	canMatchRow,
	importResultDisplay,
	resultsPresentIn,
	rowExplanation,
	rowTitle
} from "../import-display";
import { ImportMatchDialog } from "./import-match-dialog";

export const IMPORT_LOG_PAGE_SIZE = 25;
const ALL_RESULTS = "all";

@Component({
	selector: "app-import-log-panel",
	imports: [
		GameArtPipe,
		GamePoster,
		ImportMatchDialog,
		RouterLink,
		SettingsPanel,
		UiBadge,
		UiButton,
		UiChipGroup,
		UiLoadError,
		UiPagination,
		UiSkeleton
	],
	templateUrl: "./import-log-panel.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportLogPanel {
	private readonly importsService = inject(LibraryImportsService);
	private readonly toast = inject(ToastService);
	private readonly loader = injectLatestLoader();

	readonly libraryImport = input.required<LibraryImport>();
	readonly importChanged = output<LibraryImport>();
	readonly outdated = output<void>();

	protected readonly pageSize = IMPORT_LOG_PAGE_SIZE;
	protected readonly skeletonRows = [0, 1, 2, 3, 4];
	protected readonly title = rowTitle;

	protected readonly filter = signal<LibraryImportRowResult | null>(null);
	protected readonly offset = signal(0);
	protected readonly page = signal<LibraryImportRowsPage | null>(null);
	protected readonly isLoading = signal(false);
	protected readonly loadFailed = this.loader.failed;
	protected readonly matchingRow = signal<LibraryImportRow | null>(null);
	private readonly reloads = signal(0);

	protected readonly destination = computed(
		() => IMPORT_COPY[this.libraryImport().type].destination
	);
	protected readonly filterValue = computed(() => [
		this.filter() ?? ALL_RESULTS
	]);
	protected readonly filterOptions = computed<UiChipOption[]>(() => {
		const libraryImport = this.libraryImport();
		const selected = this.filter();
		const present = resultsPresentIn(libraryImport);
		const results =
			selected && !present.includes(selected)
				? [...present, selected]
				: present;
		return [
			{
				value: ALL_RESULTS,
				label: "All",
				count: libraryImport.totalRows
			},
			...results.map(result => ({
				value: result,
				label: this.display(result).label,
				count: libraryImport.counts[result]
			}))
		];
	});

	private readonly requestKey = computed(() =>
		[
			this.libraryImport().id,
			this.libraryImport().status,
			this.filter(),
			this.offset(),
			this.reloads()
		].join("|")
	);

	constructor() {
		effect(() => {
			this.requestKey();
			untracked(() => this.loadPage());
		});
	}

	protected display(result: LibraryImportRowResult) {
		return importResultDisplay(this.libraryImport().type, result);
	}

	protected explanation(row: LibraryImportRow): string {
		return rowExplanation(this.libraryImport().type, row);
	}

	protected canMatch(row: LibraryImportRow): boolean {
		return canMatchRow(this.libraryImport(), row);
	}

	protected selectFilter([value]: readonly string[]) {
		this.offset.set(0);
		this.filter.set(
			!value || value === ALL_RESULTS
				? null
				: (value as LibraryImportRowResult)
		);
	}

	protected reload() {
		this.reloads.update(count => count + 1);
	}

	protected onResolved({ row, import: updated }: ResolvedLibraryImportRow) {
		this.matchingRow.set(null);
		this.toast.success(
			row.result === "added"
				? `${rowTitle(row)} added to ${this.destination()}.`
				: `${rowTitle(row)}: ${this.explanation(row)}`
		);
		this.replaceRow(row);
		this.importChanged.emit(updated);
		if (this.filter()) this.reload();
	}

	protected onMatchOutdated() {
		this.matchingRow.set(null);
		this.reload();
		this.outdated.emit();
	}

	private replaceRow(updated: LibraryImportRow) {
		this.page.update(
			page =>
				page && {
					...page,
					rows: page.rows.map(row =>
						row.id === updated.id ? updated : row
					)
				}
		);
	}

	private loadPage() {
		this.isLoading.set(true);
		const query = {
			result: this.filter(),
			limit: IMPORT_LOG_PAGE_SIZE,
			offset: this.offset()
		};
		this.loader.load(
			this.importsService.rows(this.libraryImport().id, query),
			{
				next: page => {
					this.isLoading.set(false);
					this.page.set(page);
					if (page.rows.length === 0 && query.offset > 0)
						this.offset.set(lastPageOffset(page.total));
				},
				error: error => {
					this.isLoading.set(false);
					if (isNotFound(error)) this.outdated.emit();
				}
			}
		);
	}
}

function lastPageOffset(total: number): number {
	return Math.max(
		0,
		(Math.ceil(total / IMPORT_LOG_PAGE_SIZE) - 1) * IMPORT_LOG_PAGE_SIZE
	);
}
