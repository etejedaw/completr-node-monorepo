import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";

import { MoodTagsService } from "../../../core/services/mood-tags";
import {
	type TagGame,
	type TagGamesPage
} from "../../../core/services/mood-tags.model";
import { CoverGrid } from "../../../shared/components/cover-grid/cover-grid";
import { LibraryHero } from "../../../shared/components/library-hero/library-hero";
import { type LibraryHeroBackLink } from "../../../shared/components/library-hero/library-hero.model";
import {
	UiButton,
	UiEmptyState,
	UiEyebrow,
	UiLoadError
} from "../../../shared/ui";
import { gameArtUrl } from "../../../shared/utils/game-art";
import { TagGamesGrid } from "../components/tag-games-grid";
import { injectTagGamesPager } from "../inject-tag-games-pager";

const HERO_POSTERS = 8;

const BACK_TO_TAGS: LibraryHeroBackLink = { label: "Tags", link: "/tags" };

@Component({
	selector: "app-tag-games",
	imports: [
		RouterLink,
		CoverGrid,
		LibraryHero,
		TagGamesGrid,
		UiButton,
		UiEmptyState,
		UiEyebrow,
		UiLoadError
	],
	templateUrl: "./tag-games.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagGames {
	private readonly moodTagsService = inject(MoodTagsService);

	protected readonly backLink = BACK_TO_TAGS;
	protected readonly tag = signal("");
	protected readonly pager = injectTagGamesPager<TagGame, TagGamesPage>({
		fetch: (code, query) => this.moodTagsService.getTagGames(code, query),
		onOpened: page => this.tag.set(page.tag)
	});
	protected readonly heroPosters = computed(() =>
		this.pager
			.games()
			.slice(0, HERO_POSTERS)
			.map(game => ({
				src: gameArtUrl(game, "portrait"),
				title: game.title
			}))
	);

	constructor() {
		inject(ActivatedRoute)
			.paramMap.pipe(takeUntilDestroyed())
			.subscribe(params => {
				const code = params.get("code") ?? "";
				this.tag.set(code);
				this.pager.open(code);
			});
	}
}
