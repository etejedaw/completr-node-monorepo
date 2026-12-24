import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { ActivityDeleteButton } from "../../../shared/components/activity-delete-button/activity-delete-button";
import { GamePoster } from "../../../shared/components/game-poster/game-poster";
import { onlyTaggedGame } from "../../../shared/components/tag-activity/only-tagged-game";
import { TagActivityCovers } from "../../../shared/components/tag-activity/tag-activity-covers";
import { TagActivityPhrase } from "../../../shared/components/tag-activity/tag-activity-phrase";
import { GameArtPipe } from "../../../shared/pipes/game-art";
import {
	activityIcon,
	activityIconColorClass,
	activityLabel
} from "../../../shared/utils/activity-labels";
import { type PublicActivity } from "../public-profile.model";

const DATE_FORMAT = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric"
});

@Component({
	selector: "app-profile-activity",
	imports: [
		RouterLink,
		ActivityDeleteButton,
		GamePoster,
		TagActivityCovers,
		TagActivityPhrase,
		GameArtPipe
	],
	templateUrl: "./profile-activity.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfileActivity {
	readonly activities = input.required<PublicActivity[]>();
	readonly deletable = input(false);
	readonly deleted = output<string>();

	protected readonly rows = computed(() =>
		this.activities().map(activity => {
			const { target, game } = activity;
			const tagTarget = target?.type === "tag" ? target : null;
			return {
				activity,
				tagTarget,
				posterGame: tagTarget ? onlyTaggedGame(tagTarget) : game
			};
		})
	);

	protected readonly label = activityLabel;
	protected readonly icon = activityIcon;
	protected readonly iconColor = activityIconColorClass;

	protected date(value: string): string {
		return DATE_FORMAT.format(new Date(value));
	}
}
