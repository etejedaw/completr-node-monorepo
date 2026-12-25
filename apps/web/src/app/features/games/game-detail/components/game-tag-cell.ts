import { NgTemplateOutlet } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { MAX_TAGS_PER_GAME } from "../../../../shared/constants/mood-tags";
import { type GameTagChip } from "./game-tags.model";

@Component({
	selector: "app-game-tag-cell",
	imports: [NgTemplateOutlet, RouterLink],
	templateUrl: "./game-tag-cell.html",
	host: {
		class: "flex min-w-0 border-l transition-colors",
		"[class]": "chip().mine ? 'border-brand' : 'border-line-hover'"
	},
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameTagCell {
	readonly chip = input.required<GameTagChip>();
	readonly readonly = input(false);
	readonly atLimit = input(false);
	readonly pending = input(false);
	readonly toggled = output<void>();

	protected readonly locked = computed(
		() => this.atLimit() && !this.chip().mine
	);
	protected readonly playersLabel = computed(() => {
		const { players } = this.chip();
		return `${players} ${players === 1 ? "player" : "players"}`;
	});
	protected readonly label = computed(
		() => `${this.chip().tag}, ${this.playersLabel()}`
	);
	private readonly voteHint = computed(() => {
		if (this.chip().mine) return "Remove your vote";
		return this.atLimit()
			? `You can use up to ${MAX_TAGS_PER_GAME} tags on a game`
			: "Add your vote";
	});
	protected readonly voteTitle = computed(
		() => `${this.chip().tag} · ${this.voteHint()}`
	);
	protected readonly nameClass = computed(() => {
		if (this.chip().mine) return "text-brand";
		return this.locked() ? "text-fg-secondary" : "text-fg";
	});
	protected readonly voteIconClass = computed(() => {
		if (this.chip().mine) return "text-brand";
		return this.locked()
			? "opacity-0"
			: "text-fg-muted group-hover:text-fg";
	});
}
