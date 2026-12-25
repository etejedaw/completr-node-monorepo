import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";

import { GamePoster } from "../../../shared/components/game-poster/game-poster";
import { ProfileSectionHeader } from "../../../shared/components/profile-section-header/profile-section-header";
import { TagIcon } from "../../../shared/components/tag-icon/tag-icon";
import { GameArtPipe } from "../../../shared/pipes/game-art";
import { type PublicFavoriteTag } from "../public-profile.model";

@Component({
	selector: "app-profile-favorite-tags",
	imports: [
		GameArtPipe,
		GamePoster,
		ProfileSectionHeader,
		RouterLink,
		TagIcon
	],
	templateUrl: "./profile-favorite-tags.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfileFavoriteTags {
	readonly username = input.required<string>();
	readonly tags = input.required<readonly PublicFavoriteTag[]>();
}
