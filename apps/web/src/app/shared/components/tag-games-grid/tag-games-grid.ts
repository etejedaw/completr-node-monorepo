import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { UiButton } from "../../ui";
import { CoverGrid } from "../cover-grid/cover-grid";
import { GameCoverCard } from "../game-cover-card/game-cover-card";
import { type TagGridGame } from "./tag-games-grid.model";

@Component({
	selector: "app-tag-games-grid",
	imports: [CoverGrid, GameCoverCard, UiButton],
	templateUrl: "./tag-games-grid.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagGamesGrid {
	readonly games = input.required<readonly TagGridGame[]>();
	readonly total = input.required<number>();
	readonly loadingMore = input(false);
	readonly loadMoreFailed = input(false);

	readonly moreRequested = output<void>();

	protected readonly hasMore = computed(
		() => this.games().length < this.total()
	);

	protected playersLabel({ players }: TagGridGame) {
		if (players === undefined) return undefined;
		return `${players} ${players === 1 ? "player" : "players"}`;
	}
}
