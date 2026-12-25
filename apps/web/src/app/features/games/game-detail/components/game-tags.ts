import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	signal,
	untracked,
	viewChild
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { MoodTagsService } from "../../../../core/services/mood-tags";
import { type CommunityTag } from "../../../../core/services/mood-tags.model";
import { ViewportService } from "../../../../core/services/viewport";
import { MAX_TAGS_PER_GAME } from "../../../../shared/constants/mood-tags";
import { UiButton, UiEyebrow, UiSkeleton } from "../../../../shared/ui";
import { injectLatestLoader } from "../../../../shared/utils/inject-latest-loader";
import {
	injectTagListSync,
	sameTagSet
} from "../../../../shared/utils/inject-tag-list-sync";
import { tagCode } from "../../../../shared/utils/tag-code";
import { type CodedTag } from "../../../../shared/utils/tag-code.model";
import { GameTagCell } from "./game-tag-cell";
import {
	buildGameTagChips,
	foldGameTagChips,
	mineFirst
} from "./game-tag-chips";
import { GameTagInput } from "./game-tag-input";
import { type GameTagChip, type GameTagsStatus } from "./game-tags.model";

const CELL_SKELETONS = [0, 1, 2, 3];
const MOBILE_TAGS_SHOWN = 6;
const DESKTOP_TAGS_SHOWN = 10;
const DESKTOP_READONLY_TAGS_SHOWN = 12;

@Component({
	selector: "app-game-tags",
	imports: [
		RouterLink,
		GameTagCell,
		GameTagInput,
		UiButton,
		UiEyebrow,
		UiSkeleton
	],
	templateUrl: "./game-tags.html",
	host: {
		role: "region",
		"aria-labelledby": "tags-heading",
		class: "block bleed border-y border-line bg-surface/50"
	},
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameTags {
	readonly gameId = input.required<string>();
	readonly readonly = input(false);

	private readonly moodTagsService = inject(MoodTagsService);
	private readonly isMobile = inject(ViewportService).isMobile;
	private readonly loader = injectLatestLoader();
	private readonly tagInput = viewChild(GameTagInput);

	protected readonly maxTags = MAX_TAGS_PER_GAME;
	protected readonly cellSkeletons = CELL_SKELETONS;
	protected readonly listId = "game-tags-list";
	protected readonly status = signal<GameTagsStatus>("loading");
	protected readonly announcement = signal("");
	protected readonly expanded = signal(false);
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
	private readonly tagsShown = computed(() => {
		if (this.isMobile()) return MOBILE_TAGS_SHOWN;
		return this.readonly()
			? DESKTOP_READONLY_TAGS_SHOWN
			: DESKTOP_TAGS_SHOWN;
	});
	private readonly foldedChips = computed(() =>
		foldGameTagChips(this.chips(), this.tagsShown(), this.touchedCodes())
	);
	protected readonly foldable = computed(
		() => this.foldedChips().length < this.chips().length
	);
	protected readonly visibleChips = computed(() =>
		this.expanded() ? this.chips() : this.foldedChips()
	);
	readonly suggestionsOpen = computed(
		() => this.tagInput()?.listOpen() ?? false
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

	protected toggleExpanded() {
		this.expanded.update(expanded => !expanded);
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
		this.expanded.set(false);
		this.votes.reset([]);
		this.loader.load(this.moodTagsService.getCommunityTags(gameId), {
			next: tags => {
				this.community.set(mineFirst(tags));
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
