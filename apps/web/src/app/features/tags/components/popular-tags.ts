import {
	ChangeDetectionStrategy,
	Component,
	inject,
	signal
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { MoodTagsService } from "../../../core/services/mood-tags";
import { type PopularTag } from "../../../core/services/mood-tags.model";
import { UiButton, UiSkeleton } from "../../../shared/ui";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { gamesLabel } from "../own-tags";

const POPULAR_TAGS_SHOWN = 30;

@Component({
	selector: "app-popular-tags",
	imports: [RouterLink, UiButton, UiSkeleton],
	templateUrl: "./popular-tags.html",
	host: { class: "block mt-12 pt-6 border-t border-line" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class PopularTags {
	private readonly moodTagsService = inject(MoodTagsService);

	protected readonly loader = injectLatestLoader();
	protected readonly tags = signal<readonly PopularTag[]>([]);
	protected readonly loading = signal(true);
	protected readonly skeletonRange = [0, 1, 2, 3, 4, 5];

	constructor() {
		this.load();
	}

	protected load() {
		this.loading.set(true);
		this.loader.load(
			this.moodTagsService.getPopularTags(POPULAR_TAGS_SHOWN),
			{
				next: tags => {
					this.tags.set(tags);
					this.loading.set(false);
				},
				error: () => this.loading.set(false)
			}
		);
	}

	protected linkLabel({ tag, games }: PopularTag) {
		return `${tag}, ${gamesLabel(games)}`;
	}
}
