import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";

import { type LibraryImport } from "../../../../core/models";
import { UiAlert, UiProgress } from "../../../../shared/ui";
import { countOfGames, formatCount } from "../import-display";

@Component({
	selector: "app-import-progress",
	imports: [UiAlert, UiProgress],
	template: `
		<p class="m-0 text-sm font-medium text-fg tabular-nums">
			{{ label() }}
		</p>
		<ui-progress
			trackClass="h-2"
			[value]="libraryImport().processedRows"
			[max]="libraryImport().totalRows || 1"
		/>
		<p class="m-0 text-sm text-fg-muted leading-relaxed">
			You can close this page. The import keeps going and you'll find the
			result here when you come back.
		</p>
		@if (refreshFailing()) {
			<ui-alert tone="warning" role="status">
				We can't refresh the progress right now. We'll keep trying.
			</ui-alert>
		}
	`,
	host: { class: "flex flex-col gap-3 py-4" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportProgress {
	readonly libraryImport = input.required<LibraryImport>();
	readonly refreshFailing = input(false);

	protected readonly label = computed(() => {
		const { processedRows, totalRows } = this.libraryImport();
		return `${formatCount(processedRows)} of ${countOfGames(totalRows)} checked`;
	});
}
