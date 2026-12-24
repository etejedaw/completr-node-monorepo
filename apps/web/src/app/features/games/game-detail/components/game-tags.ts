import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	signal,
	untracked
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { MoodTagsService } from "../../../../core/services/mood-tags";
import { type CommunityTag } from "../../../../core/services/mood-tags.model";
import { MAX_TAGS_PER_GAME } from "../../../../shared/constants/mood-tags";
import { UiButton, UiSkeleton } from "../../../../shared/ui";
import { injectLatestLoader } from "../../../../shared/utils/inject-latest-loader";
import {
	injectTagListSync,
	sameTagSet
} from "../../../../shared/utils/inject-tag-list-sync";
import { tagCode } from "../../../../shared/utils/tag-code";
import { type CodedTag } from "../../../../shared/utils/tag-code.model";
import { buildGameTagChips } from "./game-tag-chips";
import { GameTagInput } from "./game-tag-input";
import { type GameTagChip, type GameTagsStatus } from "./game-tags.model";

const CHIP_SKELETONS = [0, 1, 2, 3, 4];

@Component({
	selector: "app-game-tags",
	imports: [RouterLink, GameTagInput, UiButton, UiSkeleton],
	templateUrl: "./game-tags.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameTags {
	readonly gameId = input.required<string>();
	readonly readonly = input(false);

	private readonly moodTagsService = inject(MoodTagsService);
	private readonly loader = injectLatestLoader();

	protected readonly maxTags = MAX_TAGS_PER_GAME;
	protected readonly chipSkeletons = CHIP_SKELETONS;
	protected readonly status = signal<GameTagsStatus>("loading");
	protected readonly announcement = signal("");
	private readonly community = signal<CommunityTag[]>([]);
	private readonly touchedCodes = signal<ReadonlySet<string>>(new Set());
	private readonly knownCodes = signal<ReadonlyMap<string, string>>(
		new Map()
	);

	protected readonly votes = injectTagListSync({
		save: tags =>
			this.moodTagsService.replaceGameTags(this.gameId(), [...tags]),
		sameList: sameTagSet,
		failureMessage: "Couldn't update your tags. Try again.",
		onFailed: () => this.announcement.set("Your tags weren't saved.")
	});

	protected readonly mine = computed<readonly CodedTag[]>(() =>
		this.votes.desired().map(tag => ({ tag, code: this.codeOf(tag) }))
	);
	protected readonly chips = computed(() =>
		buildGameTagChips(this.community(), this.mine(), this.touchedCodes())
	);
	protected readonly pendingCodes = computed(
		() =>
			new Set(
				[...this.votes.confirmed(), ...this.votes.desired()]
					.filter(tag => this.votes.isPending(tag))
					.map(tag => this.codeOf(tag))
			)
	);
	protected readonly mineCount = computed(() => this.votes.desired().length);
	protected readonly atLimit = computed(
		() => this.mineCount() >= MAX_TAGS_PER_GAME
	);

	constructor() {
		effect(() => {
			const gameId = this.gameId();
			untracked(() => this.load(gameId));
		});
	}

	protected retry() {
		this.load(this.gameId());
	}

	protected toggle(chip: GameTagChip) {
		if (this.readonly() || this.pendingCodes().has(chip.code)) return;
		if (chip.mine) {
			this.markTouched(chip.code);
			this.votes.set(
				this.votes
					.desired()
					.filter(tag => this.codeOf(tag) !== chip.code)
			);
			this.announcement.set(`Removed your vote for ${chip.tag}.`);
			return;
		}
		if (this.atLimit()) return;
		const version = this.myVersionOf(chip);
		this.vote({ tag: version, code: chip.code });
		this.announcement.set(`Added your vote for ${version}.`);
	}

	protected add(picked: CodedTag) {
		const alreadyMine = this.mine().some(item => item.code === picked.code);
		if (this.readonly() || this.atLimit() || alreadyMine) return;
		this.vote(picked);
		this.announcement.set(`Added ${picked.tag} to your tags.`);
	}

	protected chipLabel(chip: GameTagChip) {
		const players = `${chip.players} ${chip.players === 1 ? "player" : "players"}`;
		return `${chip.tag}, ${players}`;
	}

	protected chipTitle(chip: GameTagChip) {
		if (chip.mine) return "Remove your vote";
		return this.atLimit()
			? `You can use up to ${MAX_TAGS_PER_GAME} tags on a game`
			: "Add your vote";
	}

	private vote({ tag, code }: CodedTag) {
		this.knownCodes.update(codes => new Map(codes).set(tag, code));
		this.markTouched(code);
		this.votes.set([...this.votes.desired(), tag]);
	}

	private codeOf(tag: string) {
		return this.knownCodes().get(tag) ?? tagCode(tag);
	}

	private myVersionOf(chip: GameTagChip) {
		const item = this.community().find(({ code }) => code === chip.code);
		return item?.myVersion ?? chip.tag;
	}

	private markTouched(code: string) {
		this.touchedCodes.update(codes => new Set(codes).add(code));
	}

	private load(gameId: string) {
		this.status.set("loading");
		this.community.set([]);
		this.touchedCodes.set(new Set());
		this.knownCodes.set(new Map());
		this.announcement.set("");
		this.votes.reset([]);
		this.loader.load(this.moodTagsService.getCommunityTags(gameId), {
			next: tags => {
				this.community.set(tags);
				this.knownCodes.set(
					new Map(
						tags.flatMap(item =>
							item.myTags.map(tag => [tag, item.code] as const)
						)
					)
				);
				this.votes.reset(tags.flatMap(item => item.myTags));
				this.status.set("ready");
			},
			error: () => this.status.set("error")
		});
	}
}
