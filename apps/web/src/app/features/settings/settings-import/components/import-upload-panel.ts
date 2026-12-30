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

import { type ShelfUsage } from "../../../../core/services/library-imports.model";
import {
	UiAlert,
	UiButton,
	UiFieldError,
	UiSwitch
} from "../../../../shared/ui";
import { SettingsPanel } from "../../components/settings-panel";
import { SettingsRow } from "../../components/settings-row";
import { countOfGames } from "../import-display";
import { IMPORT_FILE_ACCEPT, importFileProblem } from "../import-file";

const STEAM_EXPORT_URL = "https://www.lorenzostanco.com/lab/steam/";
const BYTES_PER_KILOBYTE = 1024;

@Component({
	selector: "app-import-upload-panel",
	imports: [
		SettingsPanel,
		SettingsRow,
		UiAlert,
		UiButton,
		UiFieldError,
		UiSwitch
	],
	templateUrl: "./import-upload-panel.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportUploadPanel {
	readonly shelf = input.required<ShelfUsage | null>();
	readonly uploading = input(false);
	readonly disabled = input(false);
	readonly file = model.required<File | null>();
	readonly isPublic = model.required<boolean>();
	readonly error = model.required<string | null>();
	readonly submitted = output<void>();

	private readonly fileInput =
		viewChild.required<ElementRef<HTMLInputElement>>("fileInput");

	protected readonly steamExportUrl = STEAM_EXPORT_URL;
	protected readonly accept = IMPORT_FILE_ACCEPT;
	protected readonly isLocked = computed(
		() => this.uploading() || this.disabled()
	);
	protected readonly fileSize = computed(() => {
		const bytes = this.file()?.size ?? 0;
		return `${Math.max(1, Math.round(bytes / BYTES_PER_KILOBYTE))} KB`;
	});
	protected readonly spaceLeft = computed(() => {
		const shelf = this.shelf();
		if (!shelf || shelf.limit === null) return null;
		return Math.max(0, shelf.limit - shelf.used);
	});
	protected readonly spaceLeftLabel = computed(() =>
		countOfGames(this.spaceLeft() ?? 0)
	);

	protected openFilePicker() {
		if (this.isLocked()) return;
		this.fileInput().nativeElement.click();
	}

	protected onFileChosen() {
		const element = this.fileInput().nativeElement;
		const chosen = element.files?.[0];
		element.value = "";
		if (!chosen || this.isLocked()) return;
		const problem = importFileProblem(chosen);
		this.error.set(problem);
		this.file.set(problem ? null : chosen);
	}

	protected submit() {
		if (!this.file() || this.isLocked()) return;
		this.submitted.emit();
	}
}
