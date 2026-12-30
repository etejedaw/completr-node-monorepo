import {
	ChangeDetectionStrategy,
	Component,
	computed,
	type ElementRef,
	input,
	model,
	output,
	viewChild
} from "@angular/core";

import { type LibraryImportType } from "../../../../core/models";
import { type ImportSpace } from "../../../../core/services/library-imports.model";
import {
	UiAlert,
	UiButton,
	UiFieldError,
	UiSegmentedControl,
	UiSwitch
} from "../../../../shared/ui";
import { SettingsPanel } from "../../components/settings-panel";
import { SettingsRow } from "../../components/settings-row";
import { IMPORT_COPY, IMPORT_TYPE_OPTIONS } from "../import-copy";
import { countOfGames } from "../import-display";
import { IMPORT_FILE_ACCEPT, importFileProblem } from "../import-file";

const BYTES_PER_KILOBYTE = 1024;

@Component({
	selector: "app-import-upload-panel",
	imports: [
		SettingsPanel,
		SettingsRow,
		UiAlert,
		UiButton,
		UiFieldError,
		UiSegmentedControl,
		UiSwitch
	],
	templateUrl: "./import-upload-panel.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportUploadPanel {
	readonly space = input.required<ImportSpace | null>();
	readonly uploading = input(false);
	readonly blocked = input(false);
	readonly type = model.required<LibraryImportType>();
	readonly file = model.required<File | null>();
	readonly isPublic = model.required<boolean>();
	readonly error = model.required<string | null>();
	readonly submitted = output<void>();

	private readonly fileInput =
		viewChild.required<ElementRef<HTMLInputElement>>("fileInput");

	protected readonly typeOptions = IMPORT_TYPE_OPTIONS;
	protected readonly copy = computed(() => IMPORT_COPY[this.type()]);
	protected readonly accept = IMPORT_FILE_ACCEPT;
	protected readonly canSubmit = computed(
		() => this.file() !== null && !this.uploading() && !this.blocked()
	);
	protected readonly fileSize = computed(() => {
		const bytes = this.file()?.size ?? 0;
		return `${Math.max(1, Math.round(bytes / BYTES_PER_KILOBYTE))} KB`;
	});
	protected readonly spaceLeft = computed(() => {
		const space = this.space();
		if (!space || space.limit === null) return null;
		return Math.max(0, space.limit - space.used);
	});
	protected readonly spaceLeftLabel = computed(() =>
		countOfGames(this.spaceLeft() ?? 0)
	);

	protected chooseType(type: LibraryImportType) {
		if (this.uploading()) return;
		this.type.set(type);
		this.error.set(null);
	}

	protected openFilePicker() {
		if (this.uploading()) return;
		this.fileInput().nativeElement.click();
	}

	protected onFileChosen() {
		const element = this.fileInput().nativeElement;
		const chosen = element.files?.[0];
		element.value = "";
		if (!chosen || this.uploading()) return;
		const problem = importFileProblem(chosen);
		this.error.set(problem);
		this.file.set(problem ? null : chosen);
	}

	protected submit() {
		if (!this.canSubmit()) return;
		this.submitted.emit();
	}
}
