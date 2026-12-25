import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	input,
	linkedSignal,
	output
} from "@angular/core";
import { form, FormField, maxLength, validate } from "@angular/forms/signals";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { AppearancePicker } from "../../../shared/components/appearance-picker/appearance-picker";
import {
	DEFAULT_TAG_ICON,
	MAX_NEW_TAG_LENGTH,
	UNREADABLE_TAG_MESSAGE
} from "../../../shared/constants/mood-tags";
import {
	UiButton,
	UiDescription,
	UiDialog,
	UiFieldError,
	UiFieldLabel,
	UiFieldOptional,
	UiFormField,
	UiInput,
	UiLabel
} from "../../../shared/ui";
import { supportedAppearanceColor } from "../../../shared/utils/appearance";
import { isReadableTag } from "../../../shared/utils/tag-code";
import { TAG_DESCRIPTION_HINT } from "../tag-description-hint";
import { type TagEdit } from "./tag-edit-dialog.model";

const TAG_DESCRIPTION_MAX_LENGTH = 255;

function editOf(tag: UserTag): TagEdit {
	return {
		name: tag.tag,
		description: tag.description ?? "",
		icon: tag.icon,
		color: supportedAppearanceColor(tag.color)
	};
}

function keepTouchedFields(
	draft: TagEdit,
	previouslySaved: TagEdit,
	saved: TagEdit
): TagEdit {
	const pick = <K extends keyof TagEdit>(field: K) =>
		draft[field] === previouslySaved[field] ? saved[field] : draft[field];
	return {
		name: pick("name"),
		description: pick("description"),
		icon: pick("icon"),
		color: pick("color")
	};
}

@Component({
	selector: "app-tag-edit-dialog",
	imports: [
		AppearancePicker,
		FormField,
		UiButton,
		UiDescription,
		UiDialog,
		UiFieldError,
		UiFieldLabel,
		UiFieldOptional,
		UiFormField,
		UiInput,
		UiLabel
	],
	templateUrl: "./tag-edit-dialog.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagEditDialog {
	readonly tag = input.required<UserTag>();
	readonly saving = input(false);

	readonly saved = output<TagEdit>();
	readonly closed = output<void>();

	protected readonly draft = linkedSignal<TagEdit, TagEdit>({
		source: () => editOf(this.tag()),
		computation: (saved, previous) =>
			previous
				? keepTouchedFields(previous.value, previous.source, saved)
				: saved
	});
	protected readonly defaultIcon = DEFAULT_TAG_ICON;
	protected readonly descriptionHint = TAG_DESCRIPTION_HINT;
	protected readonly form = form(this.draft, path => {
		validate(path.name, ({ value }) =>
			value().trim()
				? null
				: { kind: "required", message: "Give the tag a name." }
		);
		validate(path.name, ({ value }) => {
			const name = value().trim();
			return !name || name === this.tag().tag || isReadableTag(name)
				? null
				: { kind: "unreadable", message: UNREADABLE_TAG_MESSAGE };
		});
		maxLength(path.name, ({ value }) => this.nameLimit(value()), {
			message: `Use ${MAX_NEW_TAG_LENGTH} characters or fewer.`
		});
		maxLength(path.description, TAG_DESCRIPTION_MAX_LENGTH, {
			message: `Use ${TAG_DESCRIPTION_MAX_LENGTH} characters or fewer.`
		});
	});

	constructor() {
		afterNextRender(() => this.form.name().focusBoundControl());
	}

	protected setIcon(icon: string | null) {
		this.draft.update(draft => ({ ...draft, icon }));
	}

	protected setColor(color: string | null) {
		this.draft.update(draft => ({ ...draft, color }));
	}

	protected submit(event: Event) {
		event.preventDefault();
		if (this.saving()) return;
		this.form().markAsTouched();
		if (this.form().invalid()) {
			const firstInvalid = this.form.name().invalid()
				? this.form.name
				: this.form.description;
			firstInvalid().focusBoundControl();
			return;
		}
		const edit = this.draft();
		this.saved.emit({ ...edit, name: edit.name.trim() });
	}

	protected close() {
		if (!this.saving()) this.closed.emit();
	}

	private nameLimit(name: string) {
		const savedName = this.tag().tag;
		return name.trim() === savedName
			? Math.max(MAX_NEW_TAG_LENGTH, name.length)
			: MAX_NEW_TAG_LENGTH;
	}
}
