import { type HttpErrorResponse } from "@angular/common/http";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	type OnInit,
	signal,
	untracked
} from "@angular/core";
import { Router } from "@angular/router";

import { AuthService } from "../../../core/services/auth";
import { MoodTagsService } from "../../../core/services/mood-tags";
import {
	type AddTagGamesResult,
	type CreatedTag,
	type OwnTagGame,
	type OwnTagGamesPage,
	type UpdateTagDto,
	type UserTag
} from "../../../core/services/mood-tags.model";
import { QueueService } from "../../../core/services/queue";
import { ToastService } from "../../../core/services/toast";
import { CoverGrid } from "../../../shared/components/cover-grid/cover-grid";
import { LibraryHero } from "../../../shared/components/library-hero/library-hero";
import { TagGamesGrid } from "../../../shared/components/tag-games-grid/tag-games-grid";
import { MAX_FAVORITE_TAGS } from "../../../shared/constants/mood-tags";
import { PremiumOnly } from "../../../shared/directives/premium-only";
import {
	UiBadge,
	UiButton,
	UiDialog,
	UiEmptyState,
	UiLoadError,
	UiPremiumBadge,
	UiSkeleton
} from "../../../shared/ui";
import {
	isNotFound,
	problemTitle,
	reportHttpFailure
} from "../../../shared/utils/http-failure";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { injectTagGamesPager } from "../../../shared/utils/inject-tag-games-pager";
import { injectTagListSync } from "../../../shared/utils/inject-tag-list-sync";
import { type CodedTag } from "../../../shared/utils/tag-code.model";
import { type BacklogFilters } from "../../backlog/backlog.model";
import { injectLibraryPosters } from "../../backlog/library-posters";
import { SurpriseMe } from "../../backlog/surprise-me/surprise-me";
import { addedGamesNotice } from "../added-games-notice";
import { PopularTags } from "../components/popular-tags";
import { TagHeader } from "../components/tag-header";
import { TagPicker } from "../components/tag-picker";
import { injectSelectedTag } from "../inject-selected-tag";
import {
	favoriteNamesOf,
	favoritesThenMostUsed,
	renameTag,
	tagsNamed
} from "../own-tags";
import { TagAddGamesDialog } from "../tag-add-games-dialog/tag-add-games-dialog";
import { TagCreateDialog } from "../tag-create-dialog/tag-create-dialog";
import { TagEditDialog } from "../tag-edit-dialog/tag-edit-dialog";
import { type TagEdit } from "../tag-edit-dialog/tag-edit-dialog.model";
import { TagOrderDialog } from "../tag-order-dialog/tag-order-dialog";

const ADDED_GAMES_NOTICE_MS = 8000;

function changesOf(tag: UserTag, edit: TagEdit) {
	const dto: UpdateTagDto = {};
	if (edit.name !== tag.tag) dto.newTag = edit.name;
	const description = edit.description.trim();
	if (description !== (tag.description ?? ""))
		dto.description = description || null;
	if (edit.icon !== tag.icon) dto.icon = edit.icon;
	if (edit.color !== tag.color) dto.color = edit.color;
	return dto;
}

@Component({
	selector: "app-tags-page",
	imports: [
		CoverGrid,
		LibraryHero,
		PopularTags,
		PremiumOnly,
		SurpriseMe,
		TagAddGamesDialog,
		TagCreateDialog,
		TagEditDialog,
		TagGamesGrid,
		TagHeader,
		TagOrderDialog,
		TagPicker,
		UiBadge,
		UiButton,
		UiDialog,
		UiEmptyState,
		UiLoadError,
		UiPremiumBadge,
		UiSkeleton
	],
	templateUrl: "./tags-page.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export default class TagsPage implements OnInit {
	private readonly moodTagsService = inject(MoodTagsService);
	private readonly queueService = inject(QueueService);
	private readonly toast = inject(ToastService);
	private readonly router = inject(Router);
	private readonly destroyRef = inject(DestroyRef);
	private readonly queueLoader = injectLatestLoader();

	protected readonly tagsLoader = injectLatestLoader();
	protected readonly isPremium = inject(AuthService).isPremium;
	protected readonly heroPosters = injectLibraryPosters();
	protected readonly maxFavorites = MAX_FAVORITE_TAGS;
	protected readonly pillSkeletons = [0, 1, 2, 3, 4, 5, 6, 7];

	protected readonly tags = signal<UserTag[]>([]);
	protected readonly loading = signal(true);
	protected readonly saving = signal(false);
	protected readonly creating = signal(false);
	protected readonly ordering = signal(false);
	protected readonly editingTag = signal<UserTag | null>(null);
	protected readonly pendingDelete = signal<UserTag | null>(null);
	protected readonly addingGamesTo = signal<CodedTag | null>(null);
	protected readonly surprisingFrom = signal<UserTag | null>(null);
	protected readonly surpriseFilters = computed<BacklogFilters>(() => ({
		mood_tags: this.surprisingFrom()?.code
	}));
	protected readonly queuedBacklogIds = signal<ReadonlySet<string>>(
		new Set()
	);
	protected readonly favoritesAnnouncement = signal("");

	protected readonly favorites = injectTagListSync({
		save: tags => this.moodTagsService.replaceFavoriteTags(tags),
		failureMessage: "Couldn't save your favorite tags. Try again.",
		onFailed: () =>
			this.favoritesAnnouncement.set("Your favorite tags weren't saved.")
	});
	protected readonly favoriteSet = computed(
		() => new Set(this.favorites.desired())
	);
	protected readonly favoritesFull = computed(
		() => this.favorites.desired().length >= MAX_FAVORITE_TAGS
	);
	protected readonly favoriteTags = computed(() =>
		tagsNamed(this.tags(), this.favorites.desired())
	);
	protected readonly orderedTags = computed(() =>
		favoritesThenMostUsed(this.tags(), this.favorites.desired())
	);

	protected readonly selection = injectSelectedTag(this.orderedTags);
	protected readonly games = injectTagGamesPager<OwnTagGame, OwnTagGamesPage>(
		{
			fetch: (code, query) =>
				this.moodTagsService.getMyTagGames(code, query),
			onFailed: error => {
				if (isNotFound(error)) this.onTagMissing();
			}
		}
	);
	private readonly selectedCode = computed(
		() => this.selection.selected()?.code ?? null
	);

	constructor() {
		effect(() => {
			const code = this.selectedCode();
			untracked(() =>
				code === null ? this.games.close() : this.games.open(code)
			);
		});
	}

	ngOnInit() {
		this.load();
	}

	protected load() {
		if (this.destroyRef.destroyed) return;
		this.loading.set(true);
		this.tagsLoader.load(this.moodTagsService.getMyTags(), {
			next: tags => {
				this.tags.set(tags);
				this.favorites.reset(favoriteNamesOf(tags));
				this.loading.set(false);
				this.selection.settle();
			},
			error: () => {
				this.tags.set([]);
				this.loading.set(false);
			}
		});
	}

	protected toggleFavorite(tag: string) {
		if (this.favorites.isPending(tag)) return;
		const current = this.favorites.desired();
		if (current.includes(tag)) {
			this.favorites.set(current.filter(item => item !== tag));
			this.favoritesAnnouncement.set(`Removed ${tag} from your profile.`);
			return;
		}
		if (this.favoritesFull()) return;
		this.favorites.set([...current, tag]);
		this.favoritesAnnouncement.set(`${tag} now shows on your profile.`);
	}

	protected openSurprise(tag: UserTag) {
		this.surprisingFrom.set(tag);
		this.loadQueuedBacklogIds();
	}

	protected loadQueuedBacklogIds() {
		this.queueLoader.load(this.queueService.getMyQueueBacklogIds(), {
			next: ids => this.queuedBacklogIds.set(new Set(ids))
		});
	}

	protected onTagCreated(created: CreatedTag) {
		this.creating.set(false);
		const known = this.tags().find(tag => tag.code === created.code);
		this.toast.success(known ? "Tag updated." : "Tag created.", {
			action: {
				label: "Add games",
				run: () => this.offerGamesFor(created)
			}
		});
		if (known) this.applyRename(known, created);
		else
			this.tags.update(tags => [
				...tags,
				{ ...created, usageCount: 0, favoriteOrder: null }
			]);
		this.selection.select(created.code);
		this.load();
	}

	private offerGamesFor(tag: CodedTag) {
		if (this.destroyRef.destroyed) void this.router.navigate(["/tags"]);
		else this.addingGamesTo.set(tag);
	}

	protected onGamesAdded(result: AddTagGamesResult) {
		this.addingGamesTo.set(null);
		this.tags.update(tags =>
			tags.map(tag =>
				tag.code === result.code
					? { ...tag, usageCount: result.usageCount }
					: tag
			)
		);
		if (result.code === this.selectedCode()) this.games.reload();
		const { tone, message } = addedGamesNotice(result);
		this.toast[tone](message, ADDED_GAMES_NOTICE_MS);
	}

	protected onTagMissing() {
		this.addingGamesTo.set(null);
		this.toast.error("This tag no longer exists.");
		this.load();
	}

	protected commitEdit(tag: UserTag, edit: TagEdit) {
		if (this.saving()) return;
		const changes = changesOf(tag, edit);
		if (Object.keys(changes).length === 0) {
			this.editingTag.set(null);
			return;
		}
		this.saving.set(true);
		this.moodTagsService.updateTag(tag.code, changes).subscribe({
			next: saved => {
				this.saving.set(false);
				this.editingTag.set(null);
				this.toast.success("Tag updated.");
				this.applyRename(tag, saved);
				this.load();
			},
			error: (error: HttpErrorResponse) => {
				this.saving.set(false);
				if (isNotFound(error)) {
					this.editingTag.set(null);
					this.onTagMissing();
					return;
				}
				reportHttpFailure(
					this.toast,
					error,
					problemTitle(error) ?? "Couldn't update the tag. Try again."
				);
			}
		});
	}

	protected closeEdit() {
		if (!this.saving()) this.editingTag.set(null);
	}

	protected confirmDelete() {
		const tag = this.pendingDelete();
		if (!tag || this.saving()) return;
		this.saving.set(true);
		this.moodTagsService.deleteTag(tag.code).subscribe({
			next: () => {
				this.saving.set(false);
				this.pendingDelete.set(null);
				this.toast.success("Tag deleted.");
				this.dropTag(tag.tag);
				this.load();
			},
			error: (error: HttpErrorResponse) => {
				this.saving.set(false);
				this.pendingDelete.set(null);
				if (isNotFound(error)) {
					this.onTagMissing();
					return;
				}
				reportHttpFailure(
					this.toast,
					error,
					problemTitle(error) ?? "Couldn't delete the tag. Try again."
				);
			}
		});
	}

	protected closeDelete() {
		if (!this.saving()) this.pendingDelete.set(null);
	}

	private applyRename(previous: CodedTag, renamed: CodedTag) {
		const wasSelected = this.selectedCode() === previous.code;
		const replacedNames = new Set(
			this.tags()
				.filter(
					({ code }) =>
						code === previous.code || code === renamed.code
				)
				.map(({ tag }) => tag)
		);
		this.tags.update(tags => renameTag(tags, previous.code, renamed));
		this.favorites.reset([
			...new Set(
				this.favorites
					.desired()
					.map(name => (replacedNames.has(name) ? renamed.tag : name))
			)
		]);
		if (wasSelected) this.selection.replace(renamed.code);
	}

	private dropTag(name: string) {
		this.tags.update(tags => tags.filter(tag => tag.tag !== name));
		this.favorites.reset(
			this.favorites.desired().filter(favorite => favorite !== name)
		);
		this.selection.settle();
	}
}
