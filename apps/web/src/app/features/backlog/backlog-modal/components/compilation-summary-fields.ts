import {
	ChangeDetectionStrategy,
	Component,
	input,
	model
} from "@angular/core";
import { type FieldTree, FormField } from "@angular/forms/signals";

import { type BacklogEntry } from "../../../../core/models";
import { CompilationSummaryBadge } from "../../../../shared/components/compilation-summary-badge/compilation-summary-badge";
import { StarRating } from "../../../../shared/components/star-rating/star-rating";
import {
	UiFieldLabel,
	UiFieldOptional,
	UiSwitch,
	UiTextarea
} from "../../../../shared/ui";

@Component({
	selector: "app-compilation-summary-fields",
	imports: [
		CompilationSummaryBadge,
		FormField,
		StarRating,
		UiFieldLabel,
		UiFieldOptional,
		UiSwitch,
		UiTextarea
	],
	templateUrl: "./compilation-summary-fields.html",
	host: { class: "flex flex-col gap-5" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class CompilationSummaryFields {
	readonly entry = input.required<BacklogEntry>();
	readonly rating = input.required<FieldTree<number | null>>();
	readonly notes = input.required<FieldTree<string>>();
	readonly isPublic = model.required<boolean>();
}
