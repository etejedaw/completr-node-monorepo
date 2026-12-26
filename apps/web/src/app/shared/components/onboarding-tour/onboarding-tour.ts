import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
	signal
} from "@angular/core";

import { type UserRole } from "../../../core/models/user.model";
import { NAV_SECTIONS, visibleNavSections } from "../../../layout/nav-sections";
import { type NavItem } from "../../../layout/nav-sections.model";
import { UiButton, UiDialog } from "../../ui";
import { type SectionItem, type Step } from "./onboarding-tour.model";

const NAV_ITEMS = new Map<string, NavItem>(
	NAV_SECTIONS.flatMap(section => section.items).map(item => [
		item.route,
		item
	])
);

function tourItem(route: string, hint: string): SectionItem {
	const nav = NAV_ITEMS.get(route);
	return {
		route,
		icon: nav?.icon ?? "circle",
		name: nav?.label ?? route,
		hint,
		colorClass: nav?.iconColorClass ?? "text-brand"
	};
}

const STEPS: readonly Step[] = [
	{
		icon: "collections_bookmark",
		heading: "Your library",
		tagline: "Where your games live",
		items: [
			tourItem(
				"/backlog",
				"Every game you've played, are playing, or want to play"
			),
			tourItem("/queue", "Your priority queue"),
			tourItem("/game-shelf", "What you own"),
			tourItem("/wishlist", "Wishlist for future buys")
		]
	},
	{
		icon: "explore",
		heading: "Discover",
		tagline: "Find your next game",
		items: [
			tourItem("/games", "Full game catalog"),
			tourItem("/lists", "Curated picks"),
			tourItem("/franchises", "Sagas to track"),
			tourItem("/feed", "What your friends are playing")
		]
	}
];

function stepsFor(role: UserRole | undefined): Step[] {
	const visibleRoutes = new Set(
		visibleNavSections(role).flatMap(section =>
			section.items.map(item => item.route)
		)
	);
	return STEPS.map(step => ({
		...step,
		items: step.items.filter(item => visibleRoutes.has(item.route))
	})).filter(step => step.items.length > 0);
}

@Component({
	selector: "app-onboarding-tour",
	imports: [UiButton, UiDialog],
	template: `
		@let step = steps()[index()];
		<ui-dialog
			size="sm"
			[icon]="step.icon"
			[eyebrow]="
				'Welcome · Step ' + (index() + 1) + ' of ' + steps().length
			"
			[heading]="step.heading"
			[subheading]="step.tagline"
			(closed)="skip.emit()"
		>
			<div
				class="flex items-center gap-1.5 mb-4"
				role="progressbar"
				aria-label="Tour progress"
				[attr.aria-valuenow]="index() + 1"
				aria-valuemin="1"
				[attr.aria-valuemax]="steps().length"
			>
				@for (_ of steps(); track $index) {
					<span
						class="block h-1.5 rounded-full transition-all motion-reduce:transition-none"
						[class]="
							$index === index()
								? 'w-6 bg-brand'
								: 'w-1.5 bg-line-hover'
						"
					></span>
				}
			</div>
			<ul class="list-none m-0 p-0 flex flex-col gap-1">
				@for (item of step.items; track item.name) {
					<li class="flex items-center gap-3 py-2">
						<span
							aria-hidden="true"
							class="flex items-center justify-center w-10 h-10 rounded-card bg-surface border border-line shrink-0"
						>
							<span
								class="material-icons text-[1.25rem]"
								[class]="item.colorClass"
								>{{ item.icon }}</span
							>
						</span>
						<span class="min-w-0">
							<span
								class="block text-sm font-semibold text-fg leading-tight"
								>{{ item.name }}</span
							>
							<span
								class="block text-[0.75rem] text-fg-muted leading-snug"
								>{{ item.hint }}</span
							>
						</span>
					</li>
				}
			</ul>

			<ng-container dialogFooter>
				@if (index() === steps().length - 1) {
					<button
						uiButton
						variant="ghost"
						type="button"
						class="mr-auto max-md:!basis-full"
						(click)="seeFullGuide.emit()"
					>
						<span
							aria-hidden="true"
							class="material-icons text-base"
							>menu_book</span
						>
						Read full guide
					</button>
				} @else {
					<button
						uiButton
						variant="ghost"
						type="button"
						class="mr-auto"
						(click)="skip.emit()"
					>
						Skip
					</button>
				}
				@if (index() > 0) {
					<button
						uiButton
						variant="secondary"
						type="button"
						(click)="prev()"
					>
						Back
					</button>
				}
				@if (index() < steps().length - 1) {
					<button
						uiButton
						variant="primary"
						type="button"
						(click)="next()"
					>
						Next
					</button>
				} @else {
					<button
						uiButton
						variant="primary"
						type="button"
						(click)="done.emit()"
					>
						Let's go
					</button>
				}
			</ng-container>
		</ui-dialog>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class OnboardingTour {
	readonly role = input<UserRole>();

	private readonly requestedIndex = signal(0);
	protected readonly steps = computed(() => stepsFor(this.role()));
	protected readonly index = computed(() =>
		Math.min(this.requestedIndex(), this.steps().length - 1)
	);

	readonly done = output<void>();
	readonly skip = output<void>();
	readonly seeFullGuide = output<void>();

	protected next() {
		this.requestedIndex.set(
			Math.min(this.index() + 1, this.steps().length - 1)
		);
	}

	protected prev() {
		this.requestedIndex.set(Math.max(this.index() - 1, 0));
	}
}
