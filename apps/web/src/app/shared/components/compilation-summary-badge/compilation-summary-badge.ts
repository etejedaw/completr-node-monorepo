import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";

import { type BacklogEntry } from "../../../core/models";
import { UiBadge } from "../../ui";
import { compilationSummaryLabel } from "../../utils/compilation-summary";

@Component({
	selector: "app-compilation-summary-badge",
	imports: [UiBadge],
	template: `
		<ui-badge
			tone="brand"
			icon="library_books"
			title="Summary of a finished compilation"
			>{{ label() }}</ui-badge
		>
	`,
	host: { class: "inline-flex max-w-full" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class CompilationSummaryBadge {
	readonly entry =
		input.required<Pick<BacklogEntry, "compilationPartsCount">>();

	protected readonly label = computed(() =>
		compilationSummaryLabel(this.entry())
	);
}
