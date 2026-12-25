import {
	ChangeDetectionStrategy,
	Component,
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
import { TagGamesGrid } from "../../../shared/components/tag-games-grid/tag-games-grid";
import {
	UiButton,
	UiEmptyState,
	UiEyebrow,
	UiLoadError
} from "../../../shared/ui";
import { injectTagGamesPager } from "../../../shared/utils/inject-tag-games-pager";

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
