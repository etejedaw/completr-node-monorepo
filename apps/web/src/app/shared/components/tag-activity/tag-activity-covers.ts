import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { GameArtPipe } from "../../pipes/game-art";
import { GamePoster } from "../game-poster/game-poster";
import { type TagActivityTarget } from "./tag-activity.model";

@Component({
	selector: "app-tag-activity-covers",
	imports: [RouterLink, GamePoster, GameArtPipe],
	templateUrl: "./tag-activity-covers.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagActivityCovers {
	readonly target = input.required<TagActivityTarget>();

	protected readonly hiddenGamesCount = computed(
		() => this.target().gamesCount - this.target().games.length
	);
}
