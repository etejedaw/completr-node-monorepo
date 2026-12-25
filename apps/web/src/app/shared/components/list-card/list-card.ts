import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";
import { type Params, RouterLink } from "@angular/router";

import { GameArtPipe } from "../../pipes/game-art";
import { UiProgress } from "../../ui";
import { earnsCompletionMedal } from "../../utils/list-completion";
import { GamePoster } from "../game-poster/game-poster";
import { type ListCardList } from "./list-card.model";

const COLLAGE_SIZE = 4;

@Component({
	selector: "app-list-card",
	imports: [RouterLink, GamePoster, UiProgress, GameArtPipe],
	template: `
		<a
			class="group relative isolate block aspect-[16/10] rounded-card overflow-hidden bg-surface ring-1 ring-on-image/10 shadow-card no-underline transition duration-200 hover:-translate-y-1 hover:ring-brand/60 focus-visible:ring-brand"
			[routerLink]="['/lists', list().id]"
			[queryParams]="linkQueryParams()"
		>
			<div aria-hidden="true" class="absolute inset-0 -z-10 flex">
				@for (item of collage(); track item.id) {
					<app-game-poster
						[src]="item.game | gameArt: 'portrait'"
						[title]="item.game!.title"
						[width]="640"
						[compact]="true"
						class="flex-1 h-full transition duration-500 group-hover:scale-105"
					/>
				} @empty {
					<div
						class="flex-1 flex items-center justify-center bg-[radial-gradient(circle_at_30%_20%,var(--color-brand-subtle),transparent_70%)] text-fg-muted"
					>
						<span class="material-icons text-5xl opacity-40"
							>format_list_bulleted</span
						>
					</div>
				}
			</div>
			<div
				aria-hidden="true"
				class="absolute inset-0 -z-10 bg-gradient-to-t from-canvas via-canvas/70 to-canvas/0"
			></div>

			<div class="absolute top-3 left-3 flex flex-wrap gap-1.5">
				@if (list().isOfficial) {
					<span
						class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-tiny font-bold uppercase tracking-[0.16em] bg-canvas/70 backdrop-blur-md text-brand-hover"
					>
						<span
							aria-hidden="true"
							class="material-icons text-[0.75rem]"
							>verified</span
						>
						Official
					</span>
				}
				@if (progress()?.hasCompletionMedal) {
					<span
						class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-tiny font-bold uppercase tracking-[0.16em] bg-canvas/70 backdrop-blur-md text-success"
					>
						<span
							aria-hidden="true"
							class="material-icons text-[0.75rem]"
							>military_tech</span
						>
						Completed
					</span>
				}
				@if (showVisibility() && list().isPublic !== undefined) {
					<span
						class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-tiny font-bold uppercase tracking-[0.16em] bg-canvas/70 backdrop-blur-md text-fg"
					>
						<span
							aria-hidden="true"
							class="material-icons text-[0.75rem]"
							>{{ list().isPublic ? "public" : "lock" }}</span
						>
						{{ list().isPublic ? "Public" : "Private" }}
					</span>
				}
			</div>
			<span
				aria-hidden="true"
				class="absolute top-3 right-3 w-8 h-8 inline-flex items-center justify-center rounded-full bg-canvas/70 text-on-image backdrop-blur-md opacity-0 -translate-x-1 transition duration-200 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100"
			>
				<span class="material-icons text-lg">arrow_forward</span>
			</span>

			<div class="absolute inset-x-0 bottom-0 p-4">
				<h3
					class="m-0 font-display text-lg font-bold text-on-image leading-tight line-clamp-1 drop-shadow-cover"
				>
					{{ list().name }}
				</h3>
				@if (list().description) {
					<p
						class="m-0 mt-1 text-xs text-on-image/75 line-clamp-2 leading-snug"
					>
						{{ list().description }}
					</p>
				}
				@if (list().owner && !list().isOfficial) {
					<p class="m-0 mt-1.5 text-caption text-on-image/60">
						by &#64;{{ list().owner!.username }}
					</p>
				}
				@if (progress(); as listProgress) {
					<div class="mt-2.5 flex items-center gap-2">
						<ui-progress
							aria-hidden="true"
							class="flex-1"
							[value]="listProgress.percent"
							trackClass="h-1"
							indicatorClass="bg-gradient-to-r from-brand to-success"
						/>
						<span
							class="shrink-0 text-caption font-semibold text-on-image/80 tabular-nums"
							>{{ listProgress.completed }}/{{
								listProgress.total
							}}
							<span class="sr-only">games completed</span></span
						>
					</div>
				}
			</div>
		</a>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ListCard {
	readonly list = input.required<ListCardList>();
	readonly showVisibility = input(false);
	readonly linkQueryParams = input<Params | null>(null);

	protected readonly collage = computed(() =>
		(this.list().previewItems ?? [])
			.filter(item => item.game !== null)
			.slice(0, COLLAGE_SIZE)
	);
	protected readonly progress = computed(() => {
		const progress = this.list().progress;
		if (!progress || progress.total === 0) return null;
		return {
			...progress,
			percent: Math.round((progress.completed / progress.total) * 100),
			hasCompletionMedal: earnsCompletionMedal(
				progress.completed,
				progress.total
			)
		};
	});
}
