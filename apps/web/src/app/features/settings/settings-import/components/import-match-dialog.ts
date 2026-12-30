import { type HttpErrorResponse } from "@angular/common/http";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	type OnInit,
	output,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

import {
	type LibraryImportGame,
	type LibraryImportRow
} from "../../../../core/models";
import { LibraryImportsService } from "../../../../core/services/library-imports";
import { type ResolvedLibraryImportRow } from "../../../../core/services/library-imports.model";
import { ToastService } from "../../../../core/services/toast";
import {
	isOutdatedImport,
	libraryImportErrorMessage
} from "../../../../core/utils/library-import-error-message";
import { GamePoster } from "../../../../shared/components/game-poster/game-poster";
import { GameSearchStep } from "../../../../shared/components/game-search/game-search-step";
import { GameArtPipe } from "../../../../shared/pipes/game-art";
import { UiAlert, UiButton, UiDialog, UiSkeleton } from "../../../../shared/ui";
import { injectGameSearch } from "../../../../shared/utils/inject-game-search";
import { injectLatestLoader } from "../../../../shared/utils/inject-latest-loader";
import { rowTitle } from "../import-display";

@Component({
	selector: "app-import-match-dialog",
	imports: [
		GameArtPipe,
		GamePoster,
		GameSearchStep,
		UiAlert,
		UiButton,
		UiDialog,
		UiSkeleton
	],
	templateUrl: "./import-match-dialog.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportMatchDialog implements OnInit {
	private readonly importsService = inject(LibraryImportsService);
	private readonly toast = inject(ToastService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly candidatesLoader = injectLatestLoader();

	readonly importId = input.required<string>();
	readonly destination = input.required<string>();
	readonly row = input.required<LibraryImportRow>();
	readonly resolved = output<ResolvedLibraryImportRow>();
	readonly outdated = output<void>();
	readonly closed = output<void>();

	protected readonly skeletonRows = [0, 1, 2];
	protected readonly step = signal<"candidates" | "search">("candidates");
	protected readonly candidates = signal<LibraryImportGame[] | null>(null);
	protected readonly candidatesFailed = this.candidatesLoader.failed;
	protected readonly resolvingGameId = signal<string | null>(null);
	protected readonly searchQuery = signal("");
	protected readonly search = injectGameSearch(
		this.searchQuery,
		signal(true)
	);

	protected readonly heading = computed(() => rowTitle(this.row()));
	protected readonly hasCandidates = computed(
		() => (this.candidates()?.length ?? 0) > 0
	);

	ngOnInit() {
		this.loadCandidates();
	}

	protected loadCandidates() {
		this.candidatesLoader.load(
			this.importsService.candidates(this.importId(), this.row().id),
			{
				next: games => {
					this.candidates.set(games);
					if (games.length === 0) this.openSearch();
				},
				error: error => {
					if (isOutdatedImport(error)) this.closeAsOutdated(error);
				}
			}
		);
	}

	protected openSearch() {
		if (this.step() === "search") return;
		this.candidatesLoader.cancel();
		this.searchQuery.set(this.row().title);
		this.step.set("search");
	}

	protected backToCandidates() {
		this.step.set("candidates");
	}

	protected releaseYear(game: LibraryImportGame): string | null {
		return game.releaseAt?.substring(0, 4) ?? null;
	}

	protected pick(gameId: string) {
		if (this.resolvingGameId()) return;
		this.resolvingGameId.set(gameId);
		this.importsService
			.resolve(this.importId(), this.row().id, gameId)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: resolution => this.resolved.emit(resolution),
				error: (error: HttpErrorResponse) => {
					this.resolvingGameId.set(null);
					if (isOutdatedImport(error)) this.closeAsOutdated(error);
					else this.warn(error);
				}
			});
	}

	protected close() {
		if (this.resolvingGameId()) return;
		this.closed.emit();
	}

	private closeAsOutdated(error: unknown) {
		this.warn(error);
		this.outdated.emit();
	}

	private warn(error: unknown) {
		const message = libraryImportErrorMessage(
			error,
			"Could not add that game. Please try again."
		);
		if (message) this.toast.warning(message);
	}
}
