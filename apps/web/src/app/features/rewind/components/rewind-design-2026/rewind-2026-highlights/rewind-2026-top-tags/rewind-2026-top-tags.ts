import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";

import {
	type RewindLanguage,
	type RewindTag
} from "../../../../../../core/models/rewind.model";
import { UiEyebrow } from "../../../../../../shared/ui";
import { rewindCopy } from "../../../../rewind-copy";

@Component({
	selector: "app-rewind-2026-top-tags",
	imports: [UiEyebrow],
	templateUrl: "./rewind-2026-top-tags.html",
	host: { class: "block min-w-0" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class Rewind2026TopTags {
	readonly tags = input.required<RewindTag[]>();
	readonly language = input<RewindLanguage>("en");

	protected readonly copy = computed(
		() => rewindCopy(this.language()).highlights
	);
}
