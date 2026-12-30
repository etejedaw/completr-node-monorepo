import { DatePipe } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type LibraryImport } from "../../../../core/models";
import { UiAlert, UiBadge, UiButton } from "../../../../shared/ui";
import { SettingsPanel } from "../../components/settings-panel";
import { IMPORT_COPY } from "../import-copy";
import {
	canRetryImport,
	canUndoImport,
	countOfGames,
	formatCount,
	IMPORT_DATE_FORMAT,
	importHeading,
	importResultDisplay,
	isImportActive,
	resultsPresentIn
} from "../import-display";
import { type ImportUndoSummary } from "../settings-import.model";
import { ImportProgress } from "./import-progress";

@Component({
	selector: "app-import-status-panel",
	imports: [
		DatePipe,
		ImportProgress,
		SettingsPanel,
		UiAlert,
		UiBadge,
		UiButton
	],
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
	readonly retried = output<void>();
	readonly undoRequested = output<void>();
	readonly logRequested = output<void>();

	protected readonly copy = computed(
		() => IMPORT_COPY[this.libraryImport().type]
	);
	protected readonly dateFormat = IMPORT_DATE_FORMAT;
	protected readonly heading = computed(() =>
		importHeading(this.libraryImport())
	);
	protected readonly isActive = computed(() =>
		isImportActive(this.libraryImport())
	);
	protected readonly canRetry = computed(() =>
		canRetryImport(this.libraryImport())
	);
	protected readonly canUndo = computed(() =>
		canUndoImport(this.libraryImport())
	);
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
