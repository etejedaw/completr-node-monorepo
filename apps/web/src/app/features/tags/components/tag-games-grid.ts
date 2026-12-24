import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { CoverGrid } from "../../../shared/components/cover-grid/cover-grid";
import { GameCoverCard } from "../../../shared/components/game-cover-card/game-cover-card";
import { UiButton } from "../../../shared/ui";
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
