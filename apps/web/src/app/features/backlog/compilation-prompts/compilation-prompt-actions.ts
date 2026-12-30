import { inject, Injectable } from "@angular/core";
import { type Observable, Subject, tap } from "rxjs";

import { AuthService } from "../../../core/services/auth";
import { ToastService } from "../../../core/services/toast";
import { BacklogService } from "../backlog";
import { type CompilationFinishPrompt } from "../backlog.model";

@Injectable({ providedIn: "root" })
export class CompilationPromptActions {
	private readonly backlogService = inject(BacklogService);
	private readonly authService = inject(AuthService);
	private readonly toast = inject(ToastService);
	private readonly libraryChanges = new Subject<void>();

	readonly libraryChanged = this.libraryChanges.asObservable();

	notifyLibraryChanged() {
		this.libraryChanges.next();
	}

	createSummary(
		backlogId: string,
		prompt: CompilationFinishPrompt
	): Observable<unknown> {
		return this.backlogService.createCompilationSummary(backlogId).pipe(
			tap(() => {
				this.toast.success(
					`${prompt.compilation.title} is in My Games as a finished compilation.`
				);
				this.notifyLibraryChanged();
			})
		);
	}

	turnPromptsOff(): Observable<unknown> {
		return this.authService
			.setCompilationPromptsEnabled(false)
			.pipe(
				tap(() =>
					this.toast.success(
						"Compilation suggestions are off. You can turn them back on in Settings, under Appearance."
					)
				)
			);
	}
}
