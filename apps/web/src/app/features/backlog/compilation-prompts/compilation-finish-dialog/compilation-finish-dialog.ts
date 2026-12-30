import { DatePipe } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	inject,
	signal
} from "@angular/core";

import { problemType } from "../../../../core/utils/problem-details";
import { GamePoster } from "../../../../shared/components/game-poster/game-poster";
import { GameArtPipe } from "../../../../shared/pipes/game-art";
import { UiAlert, UiButton, UiDialog } from "../../../../shared/ui";
import { isNotFound } from "../../../../shared/utils/http-failure";
import { CompilationPromptActions } from "../compilation-prompt-actions";
import { type CompilationFinishDialogData } from "../compilation-prompts.model";
import { injectCompilationPromptDialog } from "../inject-compilation-prompt-dialog";

const SUMMARY_NOT_AVAILABLE = "COMPILATION_SUMMARY_NOT_AVAILABLE";

@Component({
	selector: "app-compilation-finish-dialog",
	imports: [DatePipe, GameArtPipe, GamePoster, UiAlert, UiButton, UiDialog],
	templateUrl: "./compilation-finish-dialog.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class CompilationFinishDialog {
	private readonly actions = inject(CompilationPromptActions);
	protected readonly dialog =
		injectCompilationPromptDialog<CompilationFinishDialogData>();
	protected readonly prompt = this.dialog.data.prompt;
	protected readonly requestedByUser =
		this.dialog.data.requestedByUser ?? false;
	protected readonly unavailable = signal(false);

	protected accept() {
		if (!this.dialog.start()) return;
		this.actions
			.createSummary(this.dialog.data.backlogId, this.prompt)
			.subscribe({
				next: () => this.dialog.close(),
				error: (error: unknown) => this.explainFailure(error)
			});
	}

	private explainFailure(error: unknown) {
		if (problemType(error) === SUMMARY_NOT_AVAILABLE || isNotFound(error)) {
			this.unavailable.set(true);
			this.dialog.fail(
				"This summary can't be added anymore. The compilation may already be in My Games, or one of its games changed."
			);
			this.actions.notifyLibraryChanged();
			return;
		}
		this.dialog.fail("Couldn't add the summary. Try again.");
	}
}
