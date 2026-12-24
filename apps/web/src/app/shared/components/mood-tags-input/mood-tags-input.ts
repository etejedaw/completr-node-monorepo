import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
	signal
} from "@angular/core";

import { MAX_NEW_TAG_LENGTH } from "../../constants/mood-tags";
import { UiIconButton } from "../../ui";
import { normalizeTag } from "../../utils/normalize-tag";
import { isReadableTag, tagCode } from "../../utils/tag-code";

@Component({
	selector: "app-mood-tags-input",
	imports: [UiIconButton],
	templateUrl: "./mood-tags-input.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MoodTagsInput {
	tags = input<string[]>([]);
	suggestions = input<string[]>([]);
	placeholder = input("Add a tag…");
	max = input(10);
	ariaLabelledby = input<string | null>(null);

	tagsChange = output<string[]>();

	protected readonly draft = signal("");
	protected readonly focused = signal(false);

	protected readonly canAdd = computed(() => this.tags().length < this.max());

	protected readonly maxLength = MAX_NEW_TAG_LENGTH;

	protected readonly filteredSuggestions = computed(() => {
		const draft = normalizeTag(this.draft());
		const all = this.suggestions().filter(s => !this.hasVersionOf(s));
		if (!draft) return all.slice(0, 8);
		const code = tagCode(draft);
		return all
			.filter(s => s.includes(draft) || tagCode(s).includes(code))
			.slice(0, 8);
	});

	protected onInput(value: string) {
		this.draft.set(value);
	}

	protected onKey(event: KeyboardEvent) {
		if (event.key === "Enter") {
			event.preventDefault();
			this.commit();
			return;
		}
		if (event.key === ",") {
			event.preventDefault();
			this.commit();
			return;
		}
		if (
			event.key === "Backspace" &&
			this.draft() === "" &&
			this.tags().length > 0
		) {
			event.preventDefault();
			this.removeAt(this.tags().length - 1);
			return;
		}
	}

	protected commit() {
		const tag = normalizeTag(this.draft());
		this.draft.set("");
		if (!isReadableTag(tag)) return;
		const version = this.existingVersionOf(tag);
		const isNew = !this.suggestions().includes(version);
		if (isNew && version.length > MAX_NEW_TAG_LENGTH) return;
		this.add(version);
	}

	protected pickSuggestion(tag: string) {
		this.draft.set("");
		this.add(tag);
	}

	private add(tag: string) {
		if (!this.canAdd() || this.hasVersionOf(tag)) return;
		this.tagsChange.emit([...this.tags(), tag]);
	}

	private hasVersionOf(tag: string) {
		const code = tagCode(tag);
		return this.tags().some(item => tagCode(item) === code);
	}

	private existingVersionOf(tag: string) {
		const suggestions = this.suggestions();
		if (suggestions.includes(tag)) return tag;
		const code = tagCode(tag);
		return suggestions.find(item => tagCode(item) === code) ?? tag;
	}

	protected removeAt(index: number) {
		const next = [...this.tags()];
		next.splice(index, 1);
		this.tagsChange.emit(next);
	}

	protected onFocus() {
		this.focused.set(true);
	}

	protected onBlur() {
		setTimeout(() => this.focused.set(false), 150);
	}
}
