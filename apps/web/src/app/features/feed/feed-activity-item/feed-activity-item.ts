import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { avatarRing } from "../../../core/utils/premium";
import { ActivityDeleteButton } from "../../../shared/components/activity-delete-button/activity-delete-button";
import { GamePoster } from "../../../shared/components/game-poster/game-poster";
import { onlyTaggedGame } from "../../../shared/components/tag-activity/only-tagged-game";
import {
	type TagActivityGame,
	type TagActivityTarget
} from "../../../shared/components/tag-activity/tag-activity.model";
import { TagActivityCovers } from "../../../shared/components/tag-activity/tag-activity-covers";
import { TagActivityPhrase } from "../../../shared/components/tag-activity/tag-activity-phrase";
import { GameArtPipe } from "../../../shared/pipes/game-art";
import { UiAvatar } from "../../../shared/ui";
import {
	activityIcon,
	activityIconColorClass,
	activityLabel
} from "../../../shared/utils/activity-labels";
import { type ActivityTarget, type FeedActivity } from "../feed.model";
import { type ActivityActor } from "./feed-activity-item.model";

const TIME_OF_DAY_FORMAT = new Intl.DateTimeFormat("en", {
	hour: "numeric",
	minute: "2-digit"
});

@Component({
	selector: "app-feed-activity-item",
	imports: [
		RouterLink,
		ActivityDeleteButton,
		GamePoster,
		TagActivityCovers,
		TagActivityPhrase,
		UiAvatar,
		GameArtPipe
	],
	templateUrl: "./feed-activity-item.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FeedActivityItem {
	readonly activity = input.required<FeedActivity>();
	readonly isOwn = input(false);

	readonly deleted = output<string>();

	protected readonly actor = computed<ActivityActor | null>(() => {
		const activity = this.activity();
		const target = activity.target;
		if (activity.type === "user_followed_by" && target?.type === "user") {
			return {
				username: target.username ?? "",
				displayName: target.name,
				avatarUrl: target.avatarUrl,
				avatarRing: avatarRing(target.role, target.hasPremium)
			};
		}
		if (!activity.user) return null;
		return {
			username: activity.user.username,
			displayName: activity.user.name || activity.user.username,
			avatarUrl: activity.user.avatarUrl,
			avatarRing: avatarRing(activity.user.role, activity.user.hasPremium)
		};
	});

	protected readonly game = computed<ActivityTarget | null>(() => {
		const activity = this.activity();
		return activity.target?.type === "game"
			? activity.target
			: activity.game;
	});

	protected readonly tagTarget = computed<TagActivityTarget | null>(() => {
		const target = this.activity().target;
		return target?.type === "tag" ? target : null;
	});

	protected readonly posterGame = computed<
		ActivityTarget | TagActivityGame | null
	>(() => {
		const tagTarget = this.tagTarget();
		return tagTarget ? onlyTaggedGame(tagTarget) : this.game();
	});

	protected readonly secondaryTarget = computed<ActivityTarget | null>(() => {
		const activity = this.activity();
		const target = activity.target;
		if (!target || target.type === "game" || target.type === "tag")
			return null;
		if (activity.type === "user_followed_by") return null;
		return target;
	});

	protected readonly actionLabel = computed(() =>
		this.isCoop() ? "is playing co-op" : this.label()
	);
	protected readonly isCoop = computed(
		() => this.activity().type === "coop_tagged"
	);
	protected readonly label = computed(() =>
		activityLabel(this.activity().type)
	);
	protected readonly icon = computed(() =>
		activityIcon(this.activity().type)
	);
	protected readonly iconColor = computed(() =>
		activityIconColorClass(this.activity().type)
	);
	protected readonly time = computed(() =>
		TIME_OF_DAY_FORMAT.format(new Date(this.activity().createdAt))
	);

	protected emitDelete(): void {
		this.deleted.emit(this.activity().id);
	}
}
