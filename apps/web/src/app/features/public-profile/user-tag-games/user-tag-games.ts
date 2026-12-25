import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";

import { type OwnTagGame } from "../../../core/services/mood-tags.model";
import { problemType } from "../../../core/utils/problem-details";
import { CoverGrid } from "../../../shared/components/cover-grid/cover-grid";
import { LibraryHero } from "../../../shared/components/library-hero/library-hero";
import { profileBackLink } from "../../../shared/components/library-hero/library-hero-back-link";
import { ProfileAccessState } from "../../../shared/components/profile-access-state/profile-access-state";
import { TagGamesGrid } from "../../../shared/components/tag-games-grid/tag-games-grid";
import { TagIcon } from "../../../shared/components/tag-icon/tag-icon";
import {
	UiButton,
	UiEmptyState,
	UiLoadError,
	UiPlainEmptyState
} from "../../../shared/ui";
import { injectTagGamesPager } from "../../../shared/utils/inject-tag-games-pager";
import { type PublicTagGamesPage } from "../public-profile.model";
import { PublicProfileService } from "../public-profile.service";
import { profileAccessErrorOf } from "../services/profile-access-error";
import { type UserTagAddress } from "./user-tag-games.model";

const TAG_NOT_FOUND_ERROR = "MOOD_TAGS_TAG_NOT_FOUND";

@Component({
	selector: "app-user-tag-games",
	imports: [
		RouterLink,
		CoverGrid,
		LibraryHero,
		ProfileAccessState,
		TagGamesGrid,
		TagIcon,
		UiButton,
		UiEmptyState,
		UiLoadError,
		UiPlainEmptyState
	],
	templateUrl: "./user-tag-games.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserTagGames {
	private readonly profileService = inject(PublicProfileService);
	private readonly address = signal<UserTagAddress>({
		username: "",
		code: ""
	});
	private readonly loadError = signal<unknown>(null);

	protected readonly details = signal<PublicTagGamesPage | null>(null);
	protected readonly pager = injectTagGamesPager<
		OwnTagGame,
		PublicTagGamesPage,
		UserTagAddress
	>({
		fetch: ({ username, code }, query) =>
			this.profileService.getTagGames(username, code, query),
		onOpened: page => this.details.set(page),
		onFailed: error => this.loadError.set(error)
	});

	protected readonly username = computed(() => this.address().username);
	protected readonly code = computed(
		() => this.details()?.code ?? this.address().code
	);
	protected readonly heading = computed(
		() => this.details()?.tag ?? this.address().code
	);
	protected readonly backLink = computed(() =>
		profileBackLink(this.username())
	);
	protected readonly isTagMissing = computed(
		() => problemType(this.loadError()) === TAG_NOT_FOUND_ERROR
	);
	protected readonly accessError = computed(() =>
		profileAccessErrorOf(this.loadError())
	);

	constructor() {
		inject(ActivatedRoute)
			.paramMap.pipe(takeUntilDestroyed())
			.subscribe(params =>
				this.open({
					username: params.get("username") ?? "",
					code: params.get("code") ?? ""
				})
			);
	}

	protected retry() {
		this.open(this.address());
	}

	private open(address: UserTagAddress) {
		this.address.set(address);
		this.details.set(null);
		this.loadError.set(null);
		this.pager.open(address);
	}
}
