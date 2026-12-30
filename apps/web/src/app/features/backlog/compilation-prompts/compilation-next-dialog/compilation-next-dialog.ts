import {
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	inject
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

import { GamesService } from "../../../../core/services/games";
import { GamePoster } from "../../../../shared/components/game-poster/game-poster";
import { GameArtPipe } from "../../../../shared/pipes/game-art";
import { UiAlert, UiButton, UiDialog, UiEyebrow } from "../../../../shared/ui";
import {
	type CompilationNextDialogData,
	type CompilationNextDialogResult
} from "../compilation-prompts.model";
import { injectCompilationPromptDialog } from "../inject-compilation-prompt-dialog";

@Component({
	selector: "app-compilation-next-dialog",
	imports: [GameArtPipe, GamePoster, UiAlert, UiButton, UiDialog, UiEyebrow],
	templateUrl: "./compilation-next-dialog.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class CompilationNextDialog {
	private readonly gamesService = inject(GamesService);
	private readonly destroyRef = inject(DestroyRef);
	protected readonly dialog = injectCompilationPromptDialog<
		CompilationNextDialogData,
		CompilationNextDialogResult
	>();
	protected readonly prompt = this.dialog.data.prompt;

	protected accept() {
		if (!this.dialog.start()) return;
		this.gamesService
			.getByCode(this.prompt.game.code)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: game => this.dialog.close(game),
				error: () =>
					this.dialog.fail("Couldn't load this game. Try again.")
			});
	}
}
