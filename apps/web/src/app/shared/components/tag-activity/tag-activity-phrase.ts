import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { activityLabel } from "../../utils/activity-labels";
import { countOf } from "../../utils/bulk-feedback";
import { onlyTaggedGame } from "./only-tagged-game";
import { type TagActivityTarget } from "./tag-activity.model";

@Component({
	selector: "app-tag-activity-phrase",
	imports: [RouterLink],
	templateUrl: "./tag-activity-phrase.html",
	host: { class: "wrap-anywhere" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagActivityPhrase {
	readonly target = input.required<TagActivityTarget>();

	protected readonly label = activityLabel("games_tagged");
	protected readonly onlyGame = computed(() => onlyTaggedGame(this.target()));
	protected readonly gamesLabel = computed(() =>
		countOf(this.target().gamesCount, { one: "game", other: "games" })
	);
}
