import { DOCUMENT, Location } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";

import { AuthService } from "../../core/services/auth";
import {
	ADMIN_HOME,
	homeLinkFor,
	MEMBER_HOME,
	SELF_RESOLVING_HOME
} from "../../core/utils/home-route";
import { UiButton, UiEyebrow } from "../../shared/ui";
import { type HomeAction } from "./error-page.model";

const HOME_ACTIONS: Record<string, HomeAction> = {
	[MEMBER_HOME]: { icon: "dynamic_feed", label: "Go to Feed" },
	[ADMIN_HOME]: { icon: "people", label: "Go to Users" },
	[SELF_RESOLVING_HOME]: { icon: "home", label: "Go home" }
};

@Component({
	selector: "app-error-page",
	imports: [UiEyebrow, RouterLink, UiButton],
	template: `
		<section
			class="relative isolate flex flex-col items-center justify-center min-h-[70vh] text-center px-4 py-16"
			[attr.aria-labelledby]="'error-title-' + code()"
		>
			<div
				aria-hidden="true"
				class="absolute left-1/2 top-1/2 -z-10 h-72 w-72 sm:h-96 sm:w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/15 blur-3xl"
			></div>
			<span
				uiEyebrow
				tone="brand"
				class="inline-flex items-center gap-1.5"
			>
				<span aria-hidden="true" class="material-icons text-sm">{{
					icon()
				}}</span>
				Error {{ code() }}
			</span>
			<p
				aria-hidden="true"
				class="font-display m-0 mt-2 text-[7rem] sm:text-[11rem] font-bold leading-none tracking-tighter tabular-nums bg-gradient-to-b from-fg via-fg/60 to-fg/5 bg-clip-text text-transparent select-none"
			>
				{{ code() }}
			</p>
			<h1
				class="font-display m-0 mt-2 text-2xl sm:text-3xl font-bold tracking-tight"
				[id]="'error-title-' + code()"
			>
				{{ title() }}
			</h1>
			<p class="m-0 mt-3 max-w-md text-sm text-fg-secondary">
				{{ message() }}
			</p>
			<div
				class="mt-8 flex flex-wrap items-center justify-center gap-2 tap:gap-[8px]"
			>
				@if (isLoggedIn()) {
					<a
						uiButton
						variant="primary"
						[routerLink]="home().route"
						class="max-sm:min-h-[44px]"
					>
						<span
							aria-hidden="true"
							class="material-icons text-base"
							>{{ home().icon }}</span
						>
						{{ home().label }}
					</a>
					<a
						uiButton
						variant="secondary"
						routerLink="/games"
						class="max-sm:min-h-[44px]"
					>
						<span
							aria-hidden="true"
							class="material-icons text-base"
							>explore</span
						>
						Browse games
					</a>
				} @else {
					<a
						uiButton
						variant="primary"
						routerLink="/login"
						class="max-sm:min-h-[44px]"
					>
						<span
							aria-hidden="true"
							class="material-icons text-base"
							>login</span
						>
						Sign in
					</a>
				}
				<button
					uiButton
					variant="ghost"
					type="button"
					class="max-sm:min-h-[44px]"
					(click)="goBack()"
				>
					<span aria-hidden="true" class="material-icons text-base"
						>arrow_back</span
					>
					Go back
				</button>
			</div>
		</section>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ErrorPage {
	private readonly location = inject(Location);
	private readonly router = inject(Router);
	private readonly document = inject(DOCUMENT);

	private readonly auth = inject(AuthService);

	protected readonly isLoggedIn = this.auth.isLoggedIn;
	protected readonly home = computed(() => {
		const route = homeLinkFor(this.auth.user()?.role);
		return { route, ...HOME_ACTIONS[route] };
	});

	readonly code = input.required<string>();
	readonly icon = input.required<string>();
	readonly title = input.required<string>();
	readonly message = input.required<string>();

	protected goBack() {
		const history = this.document.defaultView?.history;
		if (history && history.length > 1) this.location.back();
		else
			this.router.navigateByUrl(
				this.isLoggedIn() ? this.home().route : "/login"
			);
	}
}
