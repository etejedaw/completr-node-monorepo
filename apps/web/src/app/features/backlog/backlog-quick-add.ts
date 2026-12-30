import { assertInInjectionContext, inject } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

import { type BacklogEntry, type Game } from "../../core/models";
import { DialogService } from "../../core/services/dialog";
import { GamesService } from "../../core/services/games";
import { BacklogService } from "./backlog";
import {
	BacklogModal,
	type BacklogModalResult
} from "./backlog-modal/backlog-modal";
import { type BacklogModalData } from "./backlog-modal/backlog-modal.model";
import { type BacklogQuickAddGame } from "./backlog-quick-add.model";
import { CompilationPromptActions } from "./compilation-prompts/compilation-prompt-actions";

export function injectBacklogQuickAdd(onSaved: () => void) {
	assertInInjectionContext(injectBacklogQuickAdd);
	const backlogService = inject(BacklogService);
	const gamesService = inject(GamesService);
	const dialogs = inject(DialogService);
	inject(CompilationPromptActions)
		.libraryChanged.pipe(takeUntilDestroyed())
		.subscribe(onSaved);

	const openBacklogModal = (
		entry: BacklogEntry | null,
		preselectedGame: Game | null
	) => {
		const ref = dialogs.open<BacklogModalData, BacklogModalResult>(
			BacklogModal,
			{
				data: {
					entry,
					preselectedGame,
					preselectedCompilationParent: null,
					preselectAddToQueue: false
				}
			}
		);
		ref.afterClosed.subscribe(result => {
			if (result === "saved") onSaved();
		});
	};

	const openCreateFor = (code: string) =>
		gamesService
			.getByCode(code)
			.subscribe(game => openBacklogModal(null, game));

	return (game: BacklogQuickAddGame) =>
		backlogService.getMyBacklog({ game_id: game.id }).subscribe({
			next: res => {
				const existing = res.data.backlog[0] ?? null;
				if (existing) openBacklogModal(existing, null);
				else openCreateFor(game.code);
			},
			error: () => openCreateFor(game.code)
		});
}
