import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { TagIcon } from "../../../shared/components/tag-icon/tag-icon";
import { MAX_FAVORITE_TAGS } from "../../../shared/constants/mood-tags";
import {
	UiActionMenu,
	type UiActionMenuItem,
	UiButton,
	UiIconButton
} from "../../../shared/ui";
import { MOOD_TAGS_PARAM } from "../../../shared/utils/tag-filter-params";
import { gamesLabel } from "../own-tags";

@Component({
	selector: "app-tag-header",
	imports: [TagIcon, UiActionMenu, UiButton, UiIconButton],
	templateUrl: "./tag-header.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class TagHeader {
	readonly tag = input.required<UserTag>();
	readonly headingId = input.required<string>();
	readonly favorite = input(false);
	readonly favoritesFull = input(false);
	readonly busy = input(false);

	readonly surpriseRequested = output<void>();
	readonly addGamesRequested = output<void>();
	readonly favoriteToggled = output<void>();
	readonly editRequested = output<void>();
	readonly deleteRequested = output<void>();

	protected readonly summary = computed(() => {
		const { description, usageCount } = this.tag();
		return [description, gamesLabel(usageCount)]
			.filter(Boolean)
			.join(" · ");
	});
	protected readonly starLocked = computed(
		() => this.busy() || (!this.favorite() && this.favoritesFull())
	);
	protected readonly starTitle = computed(() => {
		if (this.favorite()) return "Remove from your profile";
		return this.favoritesFull()
			? `You can show up to ${MAX_FAVORITE_TAGS} tags on your profile`
			: "Show on your profile";
	});
	protected readonly menuItems = computed<readonly UiActionMenuItem[]>(() => [
		{
			id: "games",
			icon: "videogame_asset",
			label: "Show in My Games",
			link: {
				routerLink: "/backlog",
				queryParams: { [MOOD_TAGS_PARAM]: this.tag().tag }
			}
		},
		{ id: "edit", icon: "edit", label: "Edit", disabled: this.busy() },
		{
			id: "delete",
			icon: "delete",
			label: "Delete",
			iconClass: "text-danger",
			disabled: this.busy()
		}
	]);

	protected toggleFavorite() {
		if (!this.starLocked()) this.favoriteToggled.emit();
	}

	protected runMenuAction(id: string) {
		if (id === "edit") this.editRequested.emit();
		else if (id === "delete") this.deleteRequested.emit();
	}
}
