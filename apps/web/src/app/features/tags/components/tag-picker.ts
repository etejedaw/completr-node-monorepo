import {
	afterRenderEffect,
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	input,
	linkedSignal,
	output,
	signal,
	viewChild,
	viewChildren
} from "@angular/core";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { PageSearch } from "../../../shared/components/page-search/page-search";
import { TagIcon } from "../../../shared/components/tag-icon/tag-icon";
import { UiButton, UiNoMatches } from "../../../shared/ui";
import { tagColorOf } from "../../../shared/utils/tag-appearance";
import { gamesLabel } from "../own-tags";
import { pillsWithinRows } from "./pills-within-rows";
import { type PillMeasurements } from "./tag-picker.model";

const COLLAPSED_ROWS = 3;
const PILL_GAP_PX = 8;
const MAX_TAGS_WITHOUT_FILTER = 15;

@Component({
	selector: "app-tag-picker",
	imports: [PageSearch, TagIcon, UiButton, UiNoMatches],
	templateUrl: "./tag-picker.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagPicker {
	readonly tags = input.required<readonly UserTag[]>();
	readonly selected = input.required<UserTag | null>();
	readonly favorites = input.required<ReadonlySet<string>>();
	readonly label = input.required<string>();

	readonly picked = output<string>();

	private readonly list = viewChild<ElementRef<HTMLElement>>("list");
	private readonly pills = viewChildren<ElementRef<HTMLElement>>("pill");
	private readonly measurements = signal<PillMeasurements>({
		available: 0,
		widths: []
	});

	protected readonly pillGap = PILL_GAP_PX;
	protected readonly colorOf = tagColorOf;
	protected readonly expanded = signal(false);
	protected readonly filterable = computed(
		() => this.tags().length > MAX_TAGS_WITHOUT_FILTER
	);
	protected readonly query = linkedSignal<UserTag | null, string>({
		source: this.selected,
		computation: (selected, previous) => {
			if (!previous) return "";
			const keepsSelection = previous.source?.tag === selected?.tag;
			return keepsSelection ||
				(selected && matches(selected, previous.value))
				? previous.value
				: "";
		}
	});
	protected readonly matchingTags = computed(() =>
		this.filterable()
			? this.tags().filter(tag => matches(tag, this.query()))
			: this.tags()
	);
	private readonly collapsedPills = computed(() => {
		const tags = this.matchingTags();
		const { available, widths } = this.measurements();
		if (widths.length !== tags.length) return null;
		return pillsWithinRows({
			widths,
			available,
			gap: PILL_GAP_PX,
			maxRows: COLLAPSED_ROWS,
			pinned: tags.findIndex(tag => tag.tag === this.selected()?.tag)
		});
	});
	protected readonly overflows = computed(() => {
		const collapsed = this.collapsedPills();
		return !!collapsed && collapsed.size < this.matchingTags().length;
	});

	constructor() {
		afterRenderEffect({
			read: onCleanup => {
				const list = this.list()?.nativeElement;
				if (!list) return;
				const pills = this.pills().map(pill => pill.nativeElement);
				const measure = () =>
					this.measurements.set({
						available: list.getBoundingClientRect().width,
						widths: pills.map(
							pill => pill.getBoundingClientRect().width
						)
					});
				const observer = new ResizeObserver(measure);
				for (const element of [list, ...pills])
					observer.observe(element);
				onCleanup(() => observer.disconnect());
				measure();
			}
		});
	}

	protected isHidden(index: number) {
		return !this.expanded() && this.collapsedPills()?.has(index) === false;
	}

	protected pillLabel(tag: UserTag) {
		const label = `${tag.tag}, ${gamesLabel(tag.usageCount)}`;
		return this.favorites().has(tag.tag)
			? `${label}, on your profile`
			: label;
	}

	protected toggleExpanded() {
		this.expanded.update(expanded => !expanded);
	}
}

function matches(tag: UserTag, query: string) {
	const text = query.trim().toLowerCase();
	return (
		tag.tag.toLowerCase().includes(text) ||
		(tag.description ?? "").toLowerCase().includes(text)
	);
}
