import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	linkedSignal,
	type OnInit,
	signal
} from "@angular/core";

import { AuthService } from "../../../core/services/auth";
import { OwnListPageSizeService } from "../../../core/services/own-list-page-size";
import { ThemeService } from "../../../core/services/theme";
import {
	type ThemeId,
	type ThemeOption
} from "../../../core/services/theme.model";
import { ToastService } from "../../../core/services/toast";
import { problemType } from "../../../core/utils/problem-details";
import { GiftOfferCard } from "../../../shared/components/gift-offer-card/gift-offer-card";
import {
	LARGE_OWN_LIST_PAGE_SIZE,
	OWN_LIST_PAGE_SIZE
} from "../../../shared/constants/page-sizes";
import { UiPremiumBadge, UiSwitch } from "../../../shared/ui";
import { reportHttpFailure } from "../../../shared/utils/http-failure";
import { SettingsPanel } from "../components/settings-panel";

const LARGE_PAGES_FORBIDDEN_ERROR = "USER_LARGE_PAGES_FORBIDDEN";

@Component({
	selector: "app-settings-appearance",
	imports: [GiftOfferCard, SettingsPanel, UiPremiumBadge, UiSwitch],
	templateUrl: "./settings-appearance.html",
	host: { class: "flex flex-col gap-6" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsAppearance implements OnInit {
	private readonly themeService = inject(ThemeService);
	private readonly authService = inject(AuthService);
	private readonly toast = inject(ToastService);

	protected readonly catalog = this.themeService.catalog;
	protected readonly current = signal<ThemeId>(this.themeService.currentId());
	protected readonly saving = signal<ThemeId | null>(null);
	protected readonly user = this.authService.user;

	protected readonly canUsePremiumThemes = computed(() =>
		this.authService.hasPremiumFeature("themes.premium")
	);
	protected readonly previewTiles = [0, 1, 2];

	protected readonly visibleThemes = computed(() =>
		this.canUsePremiumThemes()
			? this.catalog
			: this.catalog.filter(theme => theme.tier === "free")
	);

	protected readonly canUseLargePages = inject(OwnListPageSizeService)
		.canUseLargePages;
	protected readonly largePagesEnabled = linkedSignal(
		() => this.user()?.largePagesEnabled ?? true
	);
	protected readonly savingLargePages = signal(false);
	protected readonly compilationPromptsEnabled = linkedSignal(
		() => this.user()?.compilationPromptsEnabled ?? true
	);
	protected readonly savingCompilationPrompts = signal(false);
	protected readonly pageSize = OWN_LIST_PAGE_SIZE;
	protected readonly largePageSize = LARGE_OWN_LIST_PAGE_SIZE;

	ngOnInit() {
		this.authService.loadUser().subscribe(res => {
			const theme = res.data.user.theme;
			if (theme && theme !== this.current()) {
				this.themeService.setLocal(theme as ThemeId);
				this.current.set(theme as ThemeId);
			}
		});
	}

	protected canUse(theme: ThemeOption): boolean {
		return theme.tier === "free" || this.canUsePremiumThemes();
	}

	protected select(theme: ThemeOption) {
		if (!this.canUse(theme)) return;
		if (this.current() === theme.id) return;
		if (this.saving()) return;

		const previous = this.current();
		this.current.set(theme.id);
		this.saving.set(theme.id);

		if (!this.authService.isLoggedIn()) {
			this.themeService.setLocal(theme.id);
			this.saving.set(null);
			return;
		}

		this.themeService.persist(theme.id).subscribe({
			next: () => {
				this.saving.set(null);
				this.toast.success(`${theme.name} applied.`);
				this.authService.loadUser().subscribe();
			},
			error: err => {
				this.saving.set(null);
				this.current.set(previous);
				this.themeService.setLocal(previous);
				if (err.status === 403) {
					this.toast.warning(
						"That theme requires a premium account."
					);
				} else {
					this.toast.warning("Could not save theme.");
				}
			}
		});
	}

	protected setCompilationPrompts(enabled: boolean) {
		if (
			this.savingCompilationPrompts() ||
			enabled === this.compilationPromptsEnabled()
		)
			return;
		this.compilationPromptsEnabled.set(enabled);
		this.savingCompilationPrompts.set(true);
		this.authService.setCompilationPromptsEnabled(enabled).subscribe({
			next: () => {
				this.savingCompilationPrompts.set(false);
				this.toast.success(
					`Compilation suggestions are ${enabled ? "on" : "off"}.`
				);
			},
			error: (error: unknown) => {
				this.savingCompilationPrompts.set(false);
				this.compilationPromptsEnabled.set(!enabled);
				reportHttpFailure(
					this.toast,
					error,
					"Could not save your compilation suggestions."
				);
			}
		});
	}

	protected setLargePages(enabled: boolean) {
		if (this.savingLargePages() || enabled === this.largePagesEnabled())
			return;
		this.largePagesEnabled.set(enabled);
		this.savingLargePages.set(true);
		this.authService.setLargePagesEnabled(enabled).subscribe({
			next: () => {
				this.savingLargePages.set(false);
				this.toast.success(
					`Your collections now show ${enabled ? this.largePageSize : this.pageSize} per page.`
				);
			},
			error: (error: unknown) => {
				this.savingLargePages.set(false);
				this.largePagesEnabled.set(!enabled);
				if (problemType(error) === LARGE_PAGES_FORBIDDEN_ERROR) {
					this.toast.warning(
						"Larger pages require a premium account."
					);
					this.authService.loadUser().subscribe();
					return;
				}
				reportHttpFailure(
					this.toast,
					error,
					"Could not save the page size."
				);
			}
		});
	}
}
