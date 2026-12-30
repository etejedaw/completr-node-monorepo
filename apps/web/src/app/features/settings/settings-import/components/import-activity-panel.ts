import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { type LibraryImport } from "../../../../core/models";
import { UiButton, UiIconButton } from "../../../../shared/ui";
import { SettingsPanel } from "../../components/settings-panel";
import { IMPORT_COPY } from "../import-copy";
import {
	importHeading,
	importOutcome,
	isImportActive
} from "../import-display";
import { ImportProgress } from "./import-progress";

@Component({
	selector: "app-import-activity-panel",
	imports: [
		ImportProgress,
		RouterLink,
		SettingsPanel,
		UiButton,
		UiIconButton
	],
	template: `
		<app-settings-panel
			headingId="library-import-activity-heading"
			[heading]="heading()"
		>
			@if (!isActive()) {
				<button
					panelActions
					uiIconButton
					type="button"
					aria-label="Dismiss this notice"
					(click)="dismissed.emit()"
				>
					<span aria-hidden="true" class="material-icons text-xl"
						>close</span
					>
				</button>
			}

			<p class="sr-only" role="status">{{ heading() }}</p>

			@if (isActive()) {
				<app-import-progress
					[libraryImport]="libraryImport()"
					[refreshFailing]="refreshFailing()"
				/>
			} @else {
				<div
					class="flex flex-wrap items-center justify-between gap-3 py-3"
				>
					<p class="m-0 text-sm text-fg-secondary leading-relaxed">
						{{ outcome() }}
					</p>
					<a
						uiButton
						variant="secondary"
						size="sm"
						class="tap:min-h-[44px]"
						[routerLink]="['/settings/import', libraryImport().id]"
						>View details</a
					>
				</div>
			}
		</app-settings-panel>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportActivityPanel {
	readonly libraryImport = input.required<LibraryImport>();
	readonly refreshFailing = input(false);
	readonly dismissed = output<void>();

	protected readonly isActive = computed(() =>
		isImportActive(this.libraryImport())
	);
	protected readonly heading = computed(() => {
		const current = this.libraryImport();
		if (isImportActive(current)) return importHeading(current);
		const copy = IMPORT_COPY[current.type];
		return current.status === "failed"
			? copy.stoppedHeading
			: copy.readyHeading;
	});
	protected readonly outcome = computed(() =>
		importOutcome(this.libraryImport())
	);
}
