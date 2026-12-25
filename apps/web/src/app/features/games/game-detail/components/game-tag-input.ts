import {
	afterRenderEffect,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	type ElementRef,
	inject,
	input,
	linkedSignal,
	output,
	signal,
	viewChild
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
	catchError,
	debounceTime,
	distinctUntilChanged,
	map,
	of,
	Subject,
	switchMap
} from "rxjs";

import { MoodTagsService } from "../../../../core/services/mood-tags";
import {
	type PopularTag,
	type UserTag
} from "../../../../core/services/mood-tags.model";
import { TagIcon } from "../../../../shared/components/tag-icon/tag-icon";
import {
	MAX_NEW_TAG_LENGTH,
	TAG_SEARCH_MAX_LENGTH,
	UNREADABLE_TAG_MESSAGE
} from "../../../../shared/constants/mood-tags";
import { UiEyebrow, UiFieldError, UiInput } from "../../../../shared/ui";
import { normalizeTag } from "../../../../shared/utils/normalize-tag";
import {
	hasTagCode,
	isReadableTag,
	tagCode
} from "../../../../shared/utils/tag-code";
import { type CodedTag } from "../../../../shared/utils/tag-code.model";
import {
	buildGameTagSuggestions,
	groupGameTagSuggestions
} from "./game-tag-suggestions";
import {
	type GameTagSearchResult,
	type GameTagSuggestion
} from "./game-tags.model";

const TAG_SEARCH_DEBOUNCE_MS = 250;
const POPULAR_TAGS_REQUESTED = 20;

let nextInputId = 0;

@Component({
	selector: "app-game-tag-input",
	imports: [TagIcon, UiEyebrow, UiFieldError, UiInput],
	templateUrl: "./game-tag-input.html",
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameTagInput {
	readonly taken = input<readonly CodedTag[]>([]);
	readonly disabled = input(false);
	readonly tagPicked = output<CodedTag>();

	private readonly moodTagsService = inject(MoodTagsService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly suggestionsPanel =
		viewChild<ElementRef<HTMLElement>>("suggestionsPanel");
	private readonly searches = new Subject<string>();
	private popularRequested = false;
	private myTagsRequested = false;

	protected readonly inputId = `game-tag-input-${nextInputId++}`;
	protected readonly listboxId = `${this.inputId}-listbox`;
	protected readonly errorId = `${this.inputId}-error`;
	protected readonly maxLength = MAX_NEW_TAG_LENGTH;
	protected readonly unreadableMessage = UNREADABLE_TAG_MESSAGE;
	protected readonly query = signal("");
	protected readonly open = signal(false);
	private readonly popular = signal<PopularTag[]>([]);
	private readonly myTags = signal<UserTag[]>([]);
	private readonly searchResult = signal<GameTagSearchResult | null>(null);

	protected readonly normalizedQuery = computed(() =>
		normalizeTag(this.query())
	);
	protected readonly tooLong = computed(
		() => this.normalizedQuery().length > MAX_NEW_TAG_LENGTH
	);
	protected readonly unreadable = computed(
		() =>
			this.normalizedQuery().length > 0 &&
			!isReadableTag(this.normalizedQuery())
	);
	protected readonly invalid = computed(
		() => this.tooLong() || this.unreadable()
	);
	protected readonly alreadyTagged = computed(() => {
		const query = this.normalizedQuery();
		if (!query) return null;
		const code = tagCode(query);
		return this.taken().find(item => hasTagCode(item, code)) ?? null;
	});

	private readonly communityTags = computed(() => {
		const result = this.searchResult();
		const found =
			result?.query === this.normalizedQuery() ? result.tags : [];
		return [...found, ...this.popular()];
	});

	protected readonly suggestions = computed(() =>
		this.tooLong()
			? []
			: buildGameTagSuggestions(
					this.normalizedQuery(),
					this.taken(),
					this.myTags(),
					this.communityTags()
				)
	);
	protected readonly suggestionGroups = computed(() =>
		groupGameTagSuggestions(
			this.suggestions(),
			this.normalizedQuery() ? "Community tags" : "Popular tags"
		)
	);

	protected readonly activeIndex = linkedSignal({
		source: this.suggestions,
		computation: () => 0
	});

	readonly listOpen = computed(
		() => this.open() && !this.disabled() && this.suggestions().length > 0
	);

	protected readonly activeOptionId = computed(() =>
		this.listOpen() ? this.optionId(this.activeIndex()) : null
	);

	constructor() {
		afterRenderEffect(() => {
			this.suggestions();
			this.suggestionsPanel()?.nativeElement.scrollIntoView({
				block: "nearest"
			});
		});
		this.searches
			.pipe(
				debounceTime(TAG_SEARCH_DEBOUNCE_MS),
				distinctUntilChanged(),
				switchMap(query =>
					query
						? this.moodTagsService
								.searchTags(
									query.slice(0, TAG_SEARCH_MAX_LENGTH)
								)
								.pipe(
									map(tags => ({ query, tags })),
									catchError(() => of({ query, tags: [] }))
								)
						: of(null)
				),
				takeUntilDestroyed()
			)
			.subscribe(result => this.searchResult.set(result));
	}

	protected optionId(index: number) {
		return `${this.inputId}-option-${index}`;
	}

	protected onFocus() {
		this.open.set(true);
		this.loadPopular();
		this.loadMyTags();
	}

	protected onBlur() {
		this.open.set(false);
	}

	protected onInput(event: Event) {
		const value = (event.target as HTMLInputElement).value;
		this.query.set(value);
		this.open.set(true);
		this.searches.next(normalizeTag(value));
	}

	protected onKeydown(event: KeyboardEvent) {
		switch (event.key) {
			case "ArrowDown":
				event.preventDefault();
				this.open.set(true);
				this.moveActive(1);
				break;
			case "ArrowUp":
				event.preventDefault();
				this.open.set(true);
				this.moveActive(-1);
				break;
			case "Enter": {
				event.preventDefault();
				const suggestion = this.listOpen()
					? this.suggestions()[this.activeIndex()]
					: this.suggestions().find(item => item.kind === "new");
				if (suggestion) this.pick(suggestion);
				break;
			}
			case "Escape":
				if (!this.listOpen()) return;
				event.stopPropagation();
				this.open.set(false);
				break;
		}
	}

	protected pick(suggestion: GameTagSuggestion) {
		const { tag, code } = suggestion;
		if (this.disabled() || this.taken().some(item => item.code === code))
			return;
		this.tagPicked.emit({ tag, code });
		this.query.set("");
		this.searches.next("");
		this.open.set(false);
	}

	private moveActive(step: number) {
		const count = this.suggestions().length;
		if (count === 0) return;
		this.activeIndex.set((this.activeIndex() + step + count) % count);
	}

	private loadPopular() {
		if (this.popularRequested) return;
		this.popularRequested = true;
		this.moodTagsService
			.getPopularTags(POPULAR_TAGS_REQUESTED)
			.pipe(
				catchError(() => {
					this.popularRequested = false;
					return of([]);
				}),
				takeUntilDestroyed(this.destroyRef)
			)
			.subscribe(tags => this.popular.set(tags));
	}

	private loadMyTags() {
		if (this.myTagsRequested) return;
		this.myTagsRequested = true;
		this.moodTagsService
			.getMyTags()
			.pipe(
				catchError(() => {
					this.myTagsRequested = false;
					return of([]);
				}),
				takeUntilDestroyed(this.destroyRef)
			)
			.subscribe(tags => this.myTags.set(tags));
	}
}
