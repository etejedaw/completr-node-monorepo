import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	DOCUMENT,
	type ElementRef,
	inject,
	Injector,
	input,
	type OnChanges,
	output,
	signal,
	viewChild
} from "@angular/core";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { TagIcon } from "../../../shared/components/tag-icon/tag-icon";
import { UiButton, UiDialog, UiIconButton } from "../../../shared/ui";

@Component({
	selector: "app-tag-order-dialog",
	imports: [TagIcon, UiButton, UiDialog, UiIconButton],
	templateUrl: "./tag-order-dialog.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagOrderDialog implements OnChanges {
	readonly tags = input.required<readonly UserTag[]>();

	readonly reordered = output<readonly string[]>();
	readonly closed = output<void>();

	private readonly document = inject(DOCUMENT);
	private readonly injector = inject(Injector);
	private readonly list = viewChild<ElementRef<HTMLElement>>("list");

	protected readonly announcement = signal("");

	ngOnChanges() {
		this.keepFocusAcrossRowMoves();
	}

	protected move(event: Event, index: number, step: -1 | 1) {
		const names = this.tags().map(tag => tag.tag);
		const target = index + step;
		if (target < 0 || target >= names.length) return;
		(event.currentTarget as HTMLElement).focus();
		[names[index], names[target]] = [names[target], names[index]];
		this.announcement.set(
			`${names[target]} moved to position ${target + 1} of ${names.length}.`
		);
		this.reordered.emit(names);
	}

	private keepFocusAcrossRowMoves() {
		const focused = this.document.activeElement as HTMLElement | null;
		if (!this.list()?.nativeElement.contains(focused)) return;
		afterNextRender(() => focused?.focus(), { injector: this.injector });
	}
}
