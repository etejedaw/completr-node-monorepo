import { DatePipe } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import {
	type LibraryImport,
	type LibraryImportStatus
} from "../../../../core/models";
import { UiAlert, UiBadge, UiButton, UiProgress } from "../../../../shared/ui";
import { SettingsPanel } from "../../components/settings-panel";
import { IMPORT_COPY } from "../import-copy";
import {
	canRetryImport,
	canUndoImport,
	countOfGames,
	formatCount,
	importResultDisplay,
	isImportActive,
	resultsPresentIn
} from "../import-display";
import { type ImportUndoSummary } from "../settings-import.model";

const HEADINGS: Record<Exclude<LibraryImportStatus, "running">, string> = {
	queued: "Your import is in line",
	completed: "Import finished",
	failed: "The import stopped early",
	undone: "Import undone"
};

@Component({
	selector: "app-import-status-panel",
	imports: [DatePipe, SettingsPanel, UiAlert, UiBadge, UiButton, UiProgress],
	templateUrl: "./import-status-panel.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportStatusPanel {
	readonly libraryImport = input.required<LibraryImport>();
	readonly busy = input(false);
	readonly retrying = input(false);
	readonly downloading = input(false);
	readonly refreshFailing = input(false);
	readonly undoSummary = input<ImportUndoSummary | null>(null);
	readonly uploadExpanded = input(false);
	readonly retried = output<void>();
	readonly undoRequested = output<void>();
	readonly logRequested = output<void>();
	readonly uploadToggled = output<void>();

	protected readonly copy = computed(
		() => IMPORT_COPY[this.libraryImport().type]
	);
	protected readonly heading = computed(() => {
		const { status } = this.libraryImport();
		return status === "running"
			? this.copy().runningHeading
			: HEADINGS[status];
	});
	protected readonly isActive = computed(() =>
		isImportActive(this.libraryImport())
	);
	protected readonly canRetry = computed(() =>
		canRetryImport(this.libraryImport())
	);
	protected readonly canUndo = computed(() =>
		canUndoImport(this.libraryImport())
	);
	protected readonly progressLabel = computed(() => {
		const { processedRows, totalRows } = this.libraryImport();
		return `${formatCount(processedRows)} of ${countOfGames(totalRows)} checked`;
	});
	protected readonly results = computed(() =>
		resultsPresentIn(this.libraryImport()).map(result => ({
			result,
			count: formatCount(this.libraryImport().counts[result]),
			display: importResultDisplay(this.libraryImport().type, result)
		}))
	);
	protected readonly undoOutcome = computed(() => {
		const summary = this.undoSummary();
		if (!summary) return this.copy().undoneOutcome;
		const removed = `Removed ${countOfGames(summary.removed)} from ${this.copy().destination}.`;
		return summary.kept > 0
			? `${removed} Kept ${countOfGames(summary.kept)} you had edited.`
			: removed;
	});
}
