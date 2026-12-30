import { inject, Injectable } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
	catchError,
	concatMap,
	defer,
	EMPTY,
	from,
	type Observable,
	of,
	Subject,
	switchMap,
	tap,
	timeout
} from "rxjs";

import { type Game } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { DialogService } from "../../../core/services/dialog";
import { InterruptionsService } from "../../../core/services/interruptions";
import { ToastService } from "../../../core/services/toast";
import { BacklogService } from "../backlog";
import {
	type CompilationFinishPrompt,
	type CompilationNextPrompt,
	type CompilationPrompt
} from "../backlog.model";
import { type BacklogModalResult } from "../backlog-modal/backlog-modal";
import { type BacklogModalData } from "../backlog-modal/backlog-modal.model";
import { CompilationFinishDialog } from "./compilation-finish-dialog/compilation-finish-dialog";
import { CompilationNextDialog } from "./compilation-next-dialog/compilation-next-dialog";
import { CompilationPromptActions } from "./compilation-prompt-actions";
import {
	type CompilationFinishDialogData,
	type CompilationNextDialogData,
	type CompilationNextDialogResult,
	type SavedRun
} from "./compilation-prompts.model";

const REVIEW_FORM_WAIT_MS = 5000;
const PROMPT_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: "root" })
export class CompilationPrompts {
	private readonly backlogService = inject(BacklogService);
	private readonly authService = inject(AuthService);
	private readonly dialogs = inject(DialogService);
	private readonly interruptions = inject(InterruptionsService);
	private readonly toast = inject(ToastService);
	private readonly actions = inject(CompilationPromptActions);
	private readonly completedRuns = new Subject<SavedRun>();

	constructor() {
		this.completedRuns
			.pipe(
				concatMap(saved =>
					this.offerAfterReview(saved).pipe(catchError(() => EMPTY))
				),
				takeUntilDestroyed()
			)
			.subscribe();
	}

	runSaved(saved: SavedRun) {
		if (saved.previousStatus === "completed") return;
		if (saved.run.status !== "completed") return;
		if (!saved.run.compilationGame || saved.run.isCompilationSummary)
			return;
		if (!this.promptsEnabled()) return;
		this.completedRuns.next(saved);
	}

	finishRequested(backlogId: string, prompt: CompilationFinishPrompt) {
		this.interruptions
			.whenCalm()
			.pipe(
				switchMap(() =>
					this.showFinish({
						backlogId,
						prompt,
						requestedByUser: true
					})
				)
			)
			.subscribe();
	}

	private promptsEnabled(): boolean {
		const user = this.authService.user();
		return !!user && user.compilationPromptsEnabled !== false;
	}

	private offerAfterReview({ run, reviewFollows }: SavedRun) {
		if (!reviewFollows) return this.offer(run.id);
		return this.interruptions
			.whenBusy(REVIEW_FORM_WAIT_MS)
			.pipe(switchMap(() => this.offer(run.id)));
	}

	private offer(backlogId: string): Observable<unknown> {
		return this.interruptions.whenCalm().pipe(
			switchMap(() =>
				this.promptsEnabled()
					? this.backlogService
							.getCompilationPrompt(backlogId)
							.pipe(timeout(PROMPT_TIMEOUT_MS))
					: of(null)
			),
			switchMap(prompt => {
				if (!prompt || !this.promptsEnabled()) return EMPTY;
				return this.interruptions.isBusy()
					? this.offer(backlogId)
					: this.show(backlogId, prompt);
			})
		);
	}

	private show(
		backlogId: string,
		prompt: CompilationPrompt
	): Observable<unknown> {
		if (prompt.type === "next") return this.showNext(prompt);
		if (prompt.type !== "finish") return EMPTY;
		return this.showFinish({ backlogId, prompt });
	}

	private showFinish(data: CompilationFinishDialogData): Observable<unknown> {
		return this.dialogs.open<CompilationFinishDialogData>(
			CompilationFinishDialog,
			{ data }
		).afterClosed;
	}

	private showNext(prompt: CompilationNextPrompt): Observable<unknown> {
		return this.dialogs
			.open<CompilationNextDialogData, CompilationNextDialogResult>(
				CompilationNextDialog,
				{ data: { prompt } }
			)
			.afterClosed.pipe(
				switchMap(game =>
					game ? this.openRunForm(prompt, game) : EMPTY
				)
			);
	}

	private openRunForm(
		prompt: CompilationNextPrompt,
		game: Game
	): Observable<unknown> {
		return defer(() => from(import("../backlog-modal/backlog-modal"))).pipe(
			switchMap(
				({ BacklogModal }) =>
					this.dialogs.open<BacklogModalData, BacklogModalResult>(
						BacklogModal,
						{
							data: {
								entry: null,
								preselectedGame: game,
								preselectedCompilationParent:
									prompt.compilation as Game,
								preselectedPlatformId: prompt.platform.id,
								preselectAddToQueue: false
							}
						}
					).afterClosed
			),
			tap(result => {
				if (result === "saved") this.actions.notifyLibraryChanged();
			}),
			catchError(() => {
				this.toast.error(
					`Couldn't open the form for ${game.title}. Add it from My Games.`
				);
				return EMPTY;
			})
		);
	}
}
