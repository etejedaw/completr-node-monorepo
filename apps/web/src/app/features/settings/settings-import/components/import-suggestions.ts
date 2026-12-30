import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	signal,
	untracked
} from "@angular/core";

import {
	type LibraryImport,
	type LibraryImportSuggestion
} from "../../../../core/models";
import { LibraryImportsService } from "../../../../core/services/library-imports";
import { CoverGrid } from "../../../../shared/components/cover-grid/cover-grid";
import { GameCoverCard } from "../../../../shared/components/game-cover-card/game-cover-card";
import { UiAlert, UiButton } from "../../../../shared/ui";
import { injectLatestLoader } from "../../../../shared/utils/inject-latest-loader";
import { injectBacklogQuickAdd } from "../../../backlog/backlog-quick-add";
import { SettingsPanel } from "../../components/settings-panel";

@Component({
	selector: "app-import-suggestions",
	imports: [CoverGrid, GameCoverCard, SettingsPanel, UiAlert, UiButton],
	template: `
		@if (isShown()) {
			<app-settings-panel
				heading="The best you already own"
				headingId="library-import-suggestions-heading"
				description="Games from this import with the best Ratio that aren't in My Games yet."
			>
				<div class="flex flex-col gap-4 py-4">
					@if (libraryImport().hasNewCatalogGames) {
						<ui-alert tone="info">
							Some of your games are new to Completr. Their scores
							and playtimes arrive later, so this selection can
							still change.
						</ui-alert>
					}
					@if (loadFailed()) {
						<ui-alert>
							<div
								class="flex flex-wrap items-center gap-x-3 gap-y-2"
							>
								<span>Could not load these games.</span>
								<button
									uiButton
									type="button"
									size="sm"
									variant="secondary"
									class="tap:min-h-[44px]"
									(click)="load()"
								>
									Try again
								</button>
							</div>
						</ui-alert>
					} @else if (isFirstLoad()) {
						<app-cover-grid
							[loading]="true"
							loadingLabel="Loading the best games you own"
						/>
					} @else if (cards().length > 0) {
						<app-cover-grid [actionable]="true">
							@for (card of cards(); track card.id) {
								<li>
									<app-game-cover-card
										[game]="card"
										[ratio]="card.ratio"
										[showAddToBacklog]="true"
										(addToBacklog)="addToMyGames(card)"
									/>
								</li>
							}
						</app-cover-grid>
					}
				</div>
			</app-settings-panel>
		}
	`,
	host: { class: "block empty:hidden" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportSuggestions {
	private readonly importsService = inject(LibraryImportsService);
	private readonly loader = injectLatestLoader();

	readonly libraryImport = input.required<LibraryImport>();

	private readonly games = signal<LibraryImportSuggestion[]>([]);
	private readonly hasLoaded = signal(false);
	protected readonly loadFailed = this.loader.failed;
	protected readonly cards = computed(() =>
		this.games().map(({ coverUrl, backgroundUrl, ...game }) => ({
			...game,
			coverUrl: coverUrl ?? undefined,
			backgroundUrl: backgroundUrl ?? undefined
		}))
	);
	protected readonly isFirstLoad = computed(
		() => !this.hasLoaded() && this.libraryImport().counts.added > 0
	);
	protected readonly isShown = computed(
		() =>
			this.cards().length > 0 ||
			this.isFirstLoad() ||
			this.loadFailed() ||
			this.libraryImport().hasNewCatalogGames
	);

	protected readonly addToMyGames = injectBacklogQuickAdd(() => this.load());

	private readonly requestKey = computed(
		() => `${this.libraryImport().id}|${this.libraryImport().counts.added}`
	);

	constructor() {
		effect(() => {
			this.requestKey();
			untracked(() => this.load());
		});
	}

	protected load() {
		this.loader.load(
			this.importsService.suggestions(this.libraryImport().id),
			{
				next: games => {
					this.games.set(games);
					this.hasLoaded.set(true);
				}
			}
		);
	}
}
