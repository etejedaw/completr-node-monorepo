import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject
} from "@angular/core";
import { rxResource, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { map } from "rxjs";

import { GamesService } from "../../../core/services/games";
import { GamePoster } from "../../../shared/components/game-poster/game-poster";
import { GameArtPipe } from "../../../shared/pipes/game-art";
import {
	UiButton,
	UiEyebrow,
	UiLoadError,
	UiPlainEmptyState,
	UiSkeleton
} from "../../../shared/ui";
import { isNotFound } from "../../../shared/utils/http-failure";
import { EXTERNAL_LINK_SOURCES } from "../game-detail/game-external-links";

const YEAR_LENGTH = 4;

@Component({
	selector: "app-external-game",
	imports: [
		RouterLink,
		GameArtPipe,
		GamePoster,
		UiButton,
		UiEyebrow,
		UiLoadError,
		UiPlainEmptyState,
		UiSkeleton
	],
	templateUrl: "./external-game.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExternalGame {
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly gamesService = inject(GamesService);

	private readonly source = this.route.snapshot.data["source"] as string;
	private readonly externalId = toSignal(
		this.route.paramMap.pipe(map(params => params.get("externalId"))),
		{ requireSync: true }
	);
	private readonly linkedGames = rxResource({
		params: () => this.externalId() ?? undefined,
		stream: ({ params: externalId }) =>
			this.gamesService.getByExternalId(this.source, externalId)
	});

	protected readonly sourceLabel =
		EXTERNAL_LINK_SOURCES[this.source]?.label ?? this.source;
	protected readonly notFound = computed(() =>
		isNotFound(this.linkedGames.error())
	);
	protected readonly loadFailed = computed(
		() => this.linkedGames.error() !== undefined && !this.notFound()
	);
	protected readonly choices = computed(() => {
		const games = this.linkedGames.hasValue()
			? this.linkedGames.value()
			: [];
		if (games.length < 2) return [];
		return games.map(game => ({
			...game,
			releaseYear: game.releaseAt?.slice(0, YEAR_LENGTH) ?? null
		}));
	});

	constructor() {
		effect(() => {
			if (!this.linkedGames.hasValue()) return;
			const [game, ...others] = this.linkedGames.value();
			if (!game || others.length > 0) return;
			void this.router.navigate(["/games", game.code], {
				replaceUrl: true
			});
		});
	}

	protected retry() {
		this.linkedGames.reload();
	}
}
