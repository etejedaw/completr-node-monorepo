import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { provideRouter } from "@angular/router";
import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { of } from "rxjs";

import { type FavoriteEntry, type User } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { FavoritesService } from "../../../core/services/favorites";
import { MoodTagsService } from "../../../core/services/mood-tags";
import { GiftOffersService } from "../../../shared/components/gift-offer-card/gift-offers.service";
import { FavoritesView } from "./favorites-view";

const FAVORITES = Array.from({ length: 130 }, (_, index) => ({
	id: `f${index}`,
	position: index + 1,
	game: { id: `g${index}`, code: `game-${index}`, title: `Game ${index}` }
})) as FavoriteEntry[];

describe("FavoritesView", () => {
	const user = signal<Partial<User>>({ largePagesEnabled: true });
	const favoritesService = {
		load: vi.fn(({ limit, offset }: { limit: number; offset: number }) =>
			of({
				data: {
					favorites: FAVORITES.slice(offset, offset + limit),
					total: FAVORITES.length
				}
			})
		),
		replaceFavorites: vi.fn()
	};

	beforeEach(() => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
	});

	afterEach(() => vi.unstubAllGlobals());

	it("leaves the reorder mode when a smaller page no longer holds every favorite", async () => {
		const typist = userEvent.setup();
		const { fixture } = await render(FavoritesView, {
			providers: [
				provideRouter([]),
				{ provide: FavoritesService, useValue: favoritesService },
				{
					provide: MoodTagsService,
					useValue: { getMyTags: () => of([]) }
				},
				{
					provide: GiftOffersService,
					useValue: { listOffers: () => of([]) }
				},
				{
					provide: AuthService,
					useValue: {
						user,
						isPremium: signal(true),
						hasPremiumFeature: () => true,
						userSettled: () => of(undefined)
					}
				}
			]
		});
		await typist.click(screen.getByRole("button", { name: /Reorder/ }));
		expect(screen.getByRole("button", { name: /Done/ })).toBeVisible();

		user.set({ largePagesEnabled: false });
		fixture.detectChanges();
		await fixture.whenStable();
		fixture.detectChanges();

		expect(favoritesService.load).toHaveBeenLastCalledWith(
			expect.objectContaining({ limit: 100, offset: 0 })
		);
		expect(
			screen.queryByRole("button", { name: /Done/ })
		).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Reorder/ })).toBeDisabled();
		expect(favoritesService.replaceFavorites).not.toHaveBeenCalled();
	});
});
