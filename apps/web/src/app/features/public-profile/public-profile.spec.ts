import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { DeferBlockState } from "@angular/core/testing";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { BehaviorSubject, of, Subject, throwError } from "rxjs";

import { AuthService } from "../../core/services/auth";
import { PublicSocialService } from "../../core/services/public-social";
import { ToastService } from "../../core/services/toast";
import { GiftOffersService } from "../../shared/components/gift-offer-card/gift-offers.service";
import { FeedService } from "../feed/feed";
import { RewindService } from "../rewind/rewind";
import { PublicProfileComponent } from "./public-profile";
import {
	type ProfileSectionAccess,
	type PublicProfile
} from "./public-profile.model";
import { PublicProfileService } from "./public-profile.service";
import { PublicLibraryService } from "./services/public-library.service";
import { PublicListsService } from "./services/public-lists.service";
import { PublicReviewsService } from "./services/public-reviews.service";

const openAccess: ProfileSectionAccess = {
	profile: true,
	queue: true,
	wishlist: true,
	favorite: true,
	feed: true,
	backlog: true,
	shelf: true,
	list: true,
	platinum: true,
	franchise: true,
	rewind: true,
	tag: true
};

const closedAccess: ProfileSectionAccess = {
	profile: true,
	queue: false,
	wishlist: false,
	favorite: false,
	feed: false,
	backlog: false,
	shelf: false,
	list: false,
	platinum: false,
	franchise: false,
	rewind: false,
	tag: false
};

const recentActivity = [
	{
		id: "a1",
		type: "backlog_completed",
		createdAt: "2026-02-01T00:00:00.000Z",
		target: null,
		game: {
			type: "game",
			id: "g1",
			name: "Hades",
			code: "hades",
			backgroundUrl: null
		}
	}
];

function profile(overrides: Partial<PublicProfile> = {}): PublicProfile {
	return {
		user: {
			id: "u-ada",
			username: "ada",
			name: "Ada Lovelace",
			role: "user",
			createdAt: "2025-03-15T00:00:00.000Z"
		},
		followerCount: 3,
		followingCount: 5,
		isFollowing: false,
		backlogs: [],
		backlogTotal: 20,
		backlogStats: {
			not_started: 5,
			playing: 2,
			completed: 10,
			abandoned: 3,
			total: 20
		},
		listsTotal: 4,
		recentActivity,
		access: openAccess,
		...overrides
	} as PublicProfile;
}

function privateProfile(overrides: Partial<PublicProfile> = {}) {
	return profile({
		isPrivate: true,
		access: undefined,
		recentActivity: [],
		backlogStats: undefined,
		...overrides
	} as Partial<PublicProfile>);
}

const emptyHighlights = {
	recent: [],
	month: {
		startsAt: "2026-02-01T00:00:00.000Z",
		endsAt: "2026-02-28T00:00:00.000Z",
		completedCount: 0,
		longestPlayed: null,
		bestPersonalRatio: null,
		highestRated: null
	}
};

describe("PublicProfileComponent", () => {
	const authUser = signal<{ id: string } | null>(null);
	const loggedIn = signal(false);
	const getProfile = vi.fn();
	const follow = vi.fn();
	const unfollow = vi.fn();
	const cancelFollowRequest = vi.fn();
	const getUserFavorites = vi.fn();
	const getUserPlatinums = vi.fn();
	const getUserQueue = vi.fn();
	const getUserFranchises = vi.fn();
	const getComparison = vi.fn();
	const getUserReviews = vi.fn();
	const getHighlights = vi.fn();
	const getRewindYears = vi.fn();
	const getFavoriteTags = vi.fn();
	const listOffers = vi.fn();
	const claimOffer = vi.fn();
	const toast = {
		success: vi.fn(),
		warning: vi.fn(),
		error: vi.fn(),
		pending: vi.fn()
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
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
		authUser.set(null);
		loggedIn.set(false);
		for (const fn of [
			getProfile,
			follow,
			unfollow,
			cancelFollowRequest,
			getUserFavorites,
			getUserQueue,
			getUserPlatinums,
			getUserFranchises,
			getComparison,
			getUserReviews,
			getHighlights,
			getRewindYears,
			getFavoriteTags,
			listOffers,
			claimOffer
		]) {
			fn.mockReset();
		}
		toast.success.mockReset();
		toast.warning.mockReset();
		toast.pending.mockReset();
		toast.error.mockReset();
		getUserFavorites.mockReturnValue(of({ items: [], total: 0 }));
		getUserPlatinums.mockReturnValue(of({ items: [], total: 0 }));
		getUserQueue.mockReturnValue(of({ items: [], total: 0 }));
		getUserFranchises.mockReturnValue(of([]));
		getUserReviews.mockReturnValue(of({ reviews: [], total: 0 }));
		getHighlights.mockReturnValue(of(emptyHighlights));
		getRewindYears.mockReturnValue(of({ spotlightYear: null, years: [] }));
		listOffers.mockReturnValue(of([]));
		getFavoriteTags.mockReturnValue(of([]));
		getComparison.mockReturnValue(
			of({ inCommon: [], counts: { inCommon: 0 } })
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function renderProfile({
		data,
		user = null,
		username = "ada"
	}: {
		data: unknown;
		user?: { id: string } | null;
		username?: string;
	}) {
		authUser.set(user);
		loggedIn.set(user !== null);
		if (data instanceof Error) {
			getProfile.mockReturnValue(throwError(() => data));
		} else if (data instanceof Subject) {
			getProfile.mockReturnValue(data);
		} else {
			getProfile.mockReturnValue(of(data));
		}
		return render(PublicProfileComponent, {
			providers: [
				provideRouter([]),
				{
					provide: ActivatedRoute,
					useValue: {
						snapshot: { queryParamMap: { get: () => null } },
						paramMap: new BehaviorSubject({
							get: () => username
						})
					}
				},
				{
					provide: AuthService,
					useValue: {
						token: () => null,
						user: authUser,
						isLoggedIn: loggedIn,
						loadUser: vi.fn(() => of(null))
					}
				},
				{ provide: ToastService, useValue: toast },
				{
					provide: GiftOffersService,
					useValue: { listOffers, claimOffer, invalidate: vi.fn() }
				},
				{
					provide: FeedService,
					useValue: { deleteActivity: vi.fn(() => of({})) }
				},
				{
					provide: PublicProfileService,
					useValue: { getProfile, getFavoriteTags }
				},
				{
					provide: RewindService,
					useValue: { getYears: getRewindYears }
				},
				{
					provide: PublicSocialService,
					useValue: { follow, unfollow, cancelFollowRequest }
				},
				{
					provide: PublicLibraryService,
					useValue: {
						getUserFavorites,
						getUserPlatinums,
						getUserQueue,
						getUserFranchises,
						getComparison,
						getUserBacklog: vi.fn(() =>
							of({ items: [], total: 0 })
						),
						getUserGameShelf: vi.fn(() =>
							of({ items: [], total: 0 })
						),
						getUserWishlist: vi.fn(() =>
							of({ items: [], total: 0 })
						)
					}
				},
				{
					provide: PublicReviewsService,
					useValue: { getUserReviews, getHighlights }
				},
				{
					provide: PublicListsService,
					useValue: {
						getUserLists: vi.fn(() => of({ items: [], total: 0 })),
						getUserFollowingLists: vi.fn(() =>
							of({ items: [], total: 0 })
						)
					}
				}
			]
		});
	}

	it("shows a loading state until the profile arrives", async () => {
		await renderProfile({ data: new Subject() });

		expect(screen.getByLabelText("Loading profile")).toBeInTheDocument();
	});

	it("requests the profile of the user in the URL", async () => {
		await renderProfile({ data: profile(), username: "grace" });

		expect(getProfile).toHaveBeenCalledWith("grace");
	});

	describe("player that does not exist", () => {
		it("says the player was not found", async () => {
			await renderProfile({
				data: Object.assign(new Error("nope"), { status: 404 }),
				username: "ghost"
			});

			expect(
				await screen.findByRole("heading", { name: "Player not found" })
			).toBeInTheDocument();
			expect(
				screen.getByText(/no one called "ghost"/)
			).toBeInTheDocument();
			expect(getUserReviews).not.toHaveBeenCalled();
		});
	});

	describe("private profile", () => {
		it("shows only the identity and counters to a signed-out visitor, who is invited to sign in", async () => {
			await renderProfile({ data: privateProfile() });

			expect(
				await screen.findByRole("heading", { name: "Ada Lovelace" })
			).toBeInTheDocument();
			expect(screen.getByText("@ada")).toBeInTheDocument();
			expect(
				screen.getByText(/This profile is private/)
			).toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: "Sign in to follow" })
			).toHaveAttribute("href", "/login");
			expect(
				screen.queryByRole("button", { name: /follow/i })
			).not.toBeInTheDocument();
		});

		it("does not load any section of a private profile", async () => {
			await renderProfile({
				data: privateProfile(),
				user: { id: "u-grace" }
			});

			await screen.findByText(/This profile is private/);
			expect(getUserReviews).not.toHaveBeenCalled();
			expect(getHighlights).not.toHaveBeenCalled();
			expect(getUserFavorites).not.toHaveBeenCalled();
			expect(getUserPlatinums).not.toHaveBeenCalled();
			expect(getUserQueue).not.toHaveBeenCalled();
			expect(getUserFranchises).not.toHaveBeenCalled();
			expect(getComparison).not.toHaveBeenCalled();
			expect(
				screen.queryByLabelText("Profile stats")
			).not.toBeInTheDocument();
		});

		it("lets a signed-in visitor ask to follow when the profile accepts requests", async () => {
			const user = userEvent.setup();
			follow.mockReturnValue(
				of({ status: "pending", targetId: "u-ada" })
			);
			await renderProfile({
				data: privateProfile({ acceptFollowRequests: true }),
				user: { id: "u-grace" }
			});

			await user.click(
				await screen.findByRole("button", { name: /Request to follow/ })
			);

			expect(follow).toHaveBeenCalledWith("ada");
			expect(
				await screen.findByRole("button", { name: /Requested/ })
			).toBeInTheDocument();
		});

		it("cancels the pending request when the visitor clicks Requested", async () => {
			const user = userEvent.setup();
			cancelFollowRequest.mockReturnValue(of({}));
			await renderProfile({
				data: privateProfile({
					acceptFollowRequests: true,
					hasPendingRequest: true
				}),
				user: { id: "u-grace" }
			});

			await user.click(
				await screen.findByRole("button", { name: /Requested/ })
			);

			expect(cancelFollowRequest).toHaveBeenCalledWith("ada");
			expect(
				await screen.findByRole("button", { name: /Request to follow/ })
			).toBeInTheDocument();
		});

		it("offers no follow button when the profile does not accept requests", async () => {
			await renderProfile({
				data: privateProfile({ acceptFollowRequests: false }),
				user: { id: "u-grace" }
			});

			await screen.findByText(/This profile is private/);
			expect(
				screen.queryByRole("button", { name: /follow|requested/i })
			).not.toBeInTheDocument();
		});

		it("still lets a current follower unfollow even if requests are closed", async () => {
			await renderProfile({
				data: privateProfile({
					acceptFollowRequests: false,
					isFollowing: true
				}),
				user: { id: "u-grace" }
			});

			expect(
				await screen.findByRole("button", { name: /Following/ })
			).toBeInTheDocument();
		});
	});

	describe("public profile", () => {
		it("shows the hero, the stats and the reviews sample", async () => {
			getUserReviews.mockReturnValue(
				of({
					reviews: [
						{
							id: "r1",
							content: "Great loop",
							rating: 5,
							createdAt: "2026-01-02T00:00:00.000Z",
							game: { id: "g1", code: "hades", title: "Hades" }
						}
					],
					total: 9
				})
			);
			await renderProfile({ data: profile() });

			expect(
				await screen.findByRole("heading", { name: "Ada Lovelace" })
			).toBeInTheDocument();
			expect(screen.getByLabelText("Profile stats")).toBeInTheDocument();
			expect(await screen.findByText("Great loop")).toBeInTheDocument();
			expect(getUserReviews).toHaveBeenCalledWith("ada", { limit: 20 });
			expect(screen.getByRole("link", { name: "All 9" })).toHaveAttribute(
				"href",
				"/user/ada/reviews"
			);
		});

		it("loads the library sections the owner makes visible", async () => {
			await renderProfile({ data: profile() });

			await screen.findByLabelText("Profile stats");
			expect(getHighlights).toHaveBeenCalledWith(
				"ada",
				expect.objectContaining({ year: expect.any(Number) })
			);
			expect(getUserFavorites).toHaveBeenCalledWith("ada", {
				limit: expect.any(Number)
			});
			expect(getUserQueue).toHaveBeenCalledWith("ada", { limit: 10 });
			expect(getUserPlatinums).toHaveBeenCalledWith("ada", { limit: 8 });
			expect(getUserFranchises).toHaveBeenCalledWith("ada");
		});

		it("does not request anything the owner keeps hidden", async () => {
			await renderProfile({
				data: profile({ access: closedAccess })
			});

			await screen.findByLabelText("Profile stats");
			expect(getHighlights).not.toHaveBeenCalled();
			expect(getUserFavorites).not.toHaveBeenCalled();
			expect(getUserPlatinums).not.toHaveBeenCalled();
			expect(getUserQueue).not.toHaveBeenCalled();
			expect(getUserFranchises).not.toHaveBeenCalled();
			expect(getFavoriteTags).not.toHaveBeenCalled();
		});

		it("hides the library counters when the backlog is hidden", async () => {
			await renderProfile({
				data: profile({ access: closedAccess })
			});

			await screen.findByLabelText("Profile stats");
			expect(
				screen.queryByRole("link", { name: /In library/ })
			).not.toBeInTheDocument();
			expect(
				screen.queryByText("Library breakdown")
			).not.toBeInTheDocument();
			expect(
				screen.queryByText("Recently completed")
			).not.toBeInTheDocument();
		});

		it("shows the library counters when the backlog is visible", async () => {
			await renderProfile({ data: profile() });

			expect(
				await screen.findByRole("link", { name: /In library/ })
			).toBeInTheDocument();
			expect(screen.getByText("Library breakdown")).toBeInTheDocument();
		});

		it("shows the favorites shelf only when favorites are visible and not empty", async () => {
			getUserFavorites.mockReturnValue(
				of({
					items: [
						{
							id: "f1",
							position: 1,
							game: { id: "g1", code: "hades", title: "Hades" }
						}
					],
					total: 1
				})
			);
			await renderProfile({ data: profile() });

			expect(
				await screen.findByRole("heading", { name: "Favorite games" })
			).toBeInTheDocument();
			expect(screen.getByText("#1")).toBeInTheDocument();
		});

		it("omits the favorites shelf when favorites are hidden", async () => {
			getUserFavorites.mockReturnValue(
				of({
					items: [
						{
							id: "f1",
							position: 1,
							game: { id: "g1", code: "hades", title: "Hades" }
						}
					],
					total: 1
				})
			);
			await renderProfile({
				data: profile({ access: { ...openAccess, favorite: false } })
			});

			await screen.findByLabelText("Profile stats");
			expect(
				screen.queryByRole("heading", { name: "Favorite games" })
			).not.toBeInTheDocument();
		});

		describe("platinums", () => {
			const platinumPage = {
				items: [
					{
						id: "p1",
						backlogId: null,
						platformId: "ps5",
						platinumedAt: "2026-03-12",
						platform: {
							id: "ps5",
							name: "PlayStation 5",
							abbreviation: "PS5"
						},
						game: {
							id: "g1",
							code: "astro-bot",
							title: "Astro Bot",
							isDlc: false
						}
					}
				],
				total: 12
			};

			it("shows the latest platinums with the total and a link to all of them", async () => {
				getUserPlatinums.mockReturnValue(of(platinumPage));
				await renderProfile({ data: profile() });

				const heading = await screen.findByRole("heading", {
					name: "Platinums"
				});
				const section = heading.closest("section")!;
				expect(section).toHaveTextContent("12 platinums");
				expect(section).toHaveTextContent("Astro Bot");
				expect(section).toHaveTextContent("PS5");
				expect(section).toHaveTextContent("Mar 12, 2026");
				expect(
					section.querySelector('a[href="/user/ada/platinums"]')
				).not.toBeNull();
			});

			it("shows nothing when the owner has no platinums", async () => {
				await renderProfile({ data: profile() });

				await screen.findByLabelText("Profile stats");
				await waitFor(() =>
					expect(getUserPlatinums).toHaveBeenCalled()
				);
				expect(
					screen.queryByRole("heading", { name: "Platinums" })
				).not.toBeInTheDocument();
			});

			it("neither requests nor shows the platinums when they are hidden", async () => {
				getUserPlatinums.mockReturnValue(of(platinumPage));
				await renderProfile({
					data: profile({
						access: { ...openAccess, platinum: false }
					})
				});

				await screen.findByLabelText("Profile stats");
				expect(getUserPlatinums).not.toHaveBeenCalled();
				expect(
					screen.queryByRole("heading", { name: "Platinums" })
				).not.toBeInTheDocument();
			});
		});

		describe("favorite tags", () => {
			const favoriteTags = [
				{
					tag: "relaxing",
					code: "relaxing",
					icon: null,
					color: null,
					description: "Games to unwind with",
					total: 0,
					games: []
				},
				{
					tag: "co-op",
					code: "co-op",
					icon: null,
					color: null,
					description: null,
					total: 0,
					games: []
				}
			];

			it("shows the favorite tags in order, each linking to its page in the profile", async () => {
				getFavoriteTags.mockReturnValue(of(favoriteTags));
				await renderProfile({ data: profile() });

				const section = await screen.findByRole("region", {
					name: "Favorite tags"
				});
				const links = within(section).getAllByRole("link");
				expect(links.map(link => link.getAttribute("href"))).toEqual([
					"/user/ada/tags/relaxing",
					"/user/ada/tags/co-op"
				]);
				expect(links[0]).toHaveTextContent("relaxing");
				expect(links[0]).toHaveTextContent("Games to unwind with");
				expect(getFavoriteTags).toHaveBeenCalledWith("ada");
			});

			it("hides the section when the owner has no favorite tags", async () => {
				await renderProfile({ data: profile() });

				await waitFor(() =>
					expect(getFavoriteTags).toHaveBeenCalledWith("ada")
				);
				expect(
					screen.queryByRole("heading", { name: "Favorite tags" })
				).not.toBeInTheDocument();
			});

			it("neither requests nor shows the tags when their section is hidden", async () => {
				getFavoriteTags.mockReturnValue(of(favoriteTags));
				await renderProfile({
					data: profile({ access: { ...openAccess, tag: false } })
				});

				await screen.findByLabelText("Profile stats");
				expect(getFavoriteTags).not.toHaveBeenCalled();
				expect(screen.queryByText("relaxing")).not.toBeInTheDocument();
			});

			it("treats an API without the tag section as hidden", async () => {
				const legacyAccess: Partial<ProfileSectionAccess> = {
					...openAccess
				};
				delete legacyAccess.tag;
				getFavoriteTags.mockReturnValue(of(favoriteTags));
				await renderProfile({
					data: profile({
						access: legacyAccess as ProfileSectionAccess
					})
				});

				await screen.findByLabelText("Profile stats");
				expect(getFavoriteTags).not.toHaveBeenCalled();
			});

			it("keeps the rest of the profile when the tags request fails", async () => {
				getFavoriteTags.mockReturnValue(
					throwError(() => new Error("offline"))
				);
				await renderProfile({ data: profile() });

				expect(
					await screen.findByLabelText("Profile stats")
				).toBeInTheDocument();
				expect(
					screen.queryByRole("heading", { name: "Favorite tags" })
				).not.toBeInTheDocument();
			});
		});

		describe("sagas", () => {
			const trackedSagas = [
				{
					franchise: { id: "f1", name: "Metroid", code: "metroid" },
					gameCount: 3
				}
			];

			it("shows the tracked sagas when their section is visible, even with a hidden backlog", async () => {
				getUserFranchises.mockReturnValue(of(trackedSagas));
				await renderProfile({
					data: profile({ access: { ...openAccess, backlog: false } })
				});

				await waitFor(() =>
					expect(getUserFranchises).toHaveBeenCalledWith("ada")
				);
				expect(await screen.findByText("Metroid")).toBeInTheDocument();
			});

			it("neither requests nor shows the sagas when they are hidden", async () => {
				getUserFranchises.mockReturnValue(of(trackedSagas));
				await renderProfile({
					data: profile({
						access: { ...openAccess, franchise: false }
					})
				});

				await screen.findByLabelText("Profile stats");
				expect(getUserFranchises).not.toHaveBeenCalled();
				expect(screen.queryByText("Metroid")).not.toBeInTheDocument();
			});
		});

		describe("rewind", () => {
			const rewindYear = (year: number, finishedCount: number) => ({
				year,
				isGenerated: true,
				finishedCount,
				startedCount: 7,
				hoursPlayed: 212.5,
				persona: "marathoner" as const,
				covers: [
					{
						gameId: `g-${year}`,
						code: "hades",
						title: "Hades",
						coverUrl: null,
						backgroundUrl: null
					}
				]
			});

			it("shows the spotlight of the open year to a visitor and the other years in their own section", async () => {
				getRewindYears.mockReturnValue(
					of({
						spotlightYear: 2026,
						years: [rewindYear(2026, 18), rewindYear(2025, 9)]
					})
				);
				const view = await renderProfile({ data: profile() });

				expect(
					await screen.findByRole("heading", { name: "Rewind 2026" })
				).toBeInTheDocument();
				expect(getRewindYears).toHaveBeenCalledWith("ada");
				expect(screen.getByText("Marathoner")).toBeInTheDocument();
				expect(
					screen.getByRole("link", { name: "See @ada's Rewind" })
				).toHaveAttribute("href", "/user/ada/rewind/2026");
				for (const block of await view.fixture.getDeferBlocks())
					await block.render(DeferBlockState.Complete);
				const pastSection = await screen.findByRole("region", {
					name: "Rewind"
				});
				expect(
					within(pastSection).getByRole("link", { name: /2025/ })
				).toBeInTheDocument();
				expect(
					within(pastSection).queryByRole("link", { name: /2026/ })
				).not.toBeInTheDocument();
				expect(
					screen.queryByRole("link", { name: "Past rewinds" })
				).not.toBeInTheDocument();
			});

			it("shows no past rewinds section when the spotlight year is the only one", async () => {
				getRewindYears.mockReturnValue(
					of({ spotlightYear: 2026, years: [rewindYear(2026, 18)] })
				);
				const view = await renderProfile({ data: profile() });

				expect(
					await screen.findByRole("heading", { name: "Rewind 2026" })
				).toBeInTheDocument();
				for (const block of await view.fixture.getDeferBlocks())
					await block.render(DeferBlockState.Complete);
				expect(
					screen.queryByRole("region", { name: "Rewind" })
				).not.toBeInTheDocument();
			});

			it("invites the owner to see their own Rewind", async () => {
				getRewindYears.mockReturnValue(
					of({ spotlightYear: 2026, years: [rewindYear(2026, 18)] })
				);
				await renderProfile({
					data: profile(),
					user: { id: "u-ada" }
				});

				expect(
					await screen.findByRole("link", { name: "See your Rewind" })
				).toBeInTheDocument();
				expect(
					screen.queryByRole("link", { name: "Past rewinds" })
				).not.toBeInTheDocument();
			});

			describe("rewind gift", () => {
				const rewindGift = (status: "available" | "active") => ({
					code: "rewind-launch",
					feature: "rewind.premium" as const,
					availableFrom: "2026-11-01T00:00:00.000Z",
					availableUntil: "2099-01-31T00:00:00.000Z",
					status,
					expiresAt:
						status === "active" ? "2099-01-31T00:00:00.000Z" : null,
					canActivate: status === "available",
					hasAccess: status === "active"
				});

				beforeEach(() => {
					getRewindYears.mockReturnValue(
						of({
							spotlightYear: 2026,
							years: [rewindYear(2026, 18)]
						})
					);
					listOffers.mockReturnValue(of([rewindGift("available")]));
				});

				it("offers the Rewind gift on the owner's profile and reloads the Rewind after claiming it", async () => {
					const claim = new Subject<unknown>();
					claimOffer.mockReturnValue(claim);
					await renderProfile({
						data: profile(),
						user: { id: "u-ada" }
					});
					const activate = await screen.findByRole("button", {
						name: "Activate gift"
					});
					expect(getRewindYears).toHaveBeenCalledTimes(1);

					await userEvent.dblClick(activate);
					claim.next({ offer: rewindGift("active"), created: true });
					claim.complete();

					expect(claimOffer).toHaveBeenCalledTimes(1);
					expect(claimOffer).toHaveBeenCalledWith("rewind-launch");
					expect(
						await screen.findByText(/Gift active until/)
					).toBeInTheDocument();
					await waitFor(() =>
						expect(getRewindYears).toHaveBeenCalledTimes(2)
					);
				});

				it("never offers the owner's Rewind gift to a visitor", async () => {
					await renderProfile({
						data: profile(),
						user: { id: "u-grace" }
					});

					await screen.findByRole("heading", { name: "Rewind 2026" });
					expect(listOffers).not.toHaveBeenCalled();
					expect(
						screen.queryByRole("button", { name: "Activate gift" })
					).not.toBeInTheDocument();
				});

				it("never offers the Rewind gift to an anonymous visitor", async () => {
					await renderProfile({ data: profile() });

					await screen.findByRole("heading", { name: "Rewind 2026" });
					expect(listOffers).not.toHaveBeenCalled();
				});

				it("keeps the Rewind when the claim fails and lets the owner retry", async () => {
					claimOffer.mockReturnValueOnce(
						throwError(() => ({ status: 500, error: {} }))
					);
					await renderProfile({
						data: profile(),
						user: { id: "u-ada" }
					});

					await userEvent.click(
						await screen.findByRole("button", {
							name: "Activate gift"
						})
					);

					expect(
						await screen.findByRole("alert")
					).toBeInTheDocument();
					expect(
						screen.getByRole("heading", { name: "Rewind 2026" })
					).toBeInTheDocument();
					expect(getRewindYears).toHaveBeenCalledTimes(1);
					expect(
						screen.getByRole("button", { name: "Activate gift" })
					).toBeEnabled();
				});
			});

			it("hides the spotlight outside the December window", async () => {
				getRewindYears.mockReturnValue(
					of({ spotlightYear: null, years: [rewindYear(2025, 9)] })
				);
				await renderProfile({ data: profile() });

				await waitFor(() =>
					expect(getRewindYears).toHaveBeenCalledWith("ada")
				);
				expect(
					screen.queryByRole("heading", { name: "Rewind 2025" })
				).not.toBeInTheDocument();
			});

			it("neither requests nor shows the Rewind when its section is hidden", async () => {
				await renderProfile({
					data: profile({ access: { ...openAccess, rewind: false } })
				});

				await screen.findByLabelText("Profile stats");
				expect(getRewindYears).not.toHaveBeenCalled();
			});

			it("keeps the profile working when the Rewind request fails", async () => {
				getRewindYears.mockReturnValue(
					throwError(() =>
						Object.assign(new Error("down"), { status: 500 })
					)
				);
				await renderProfile({ data: profile() });

				expect(
					await screen.findByLabelText("Profile stats")
				).toBeInTheDocument();
				expect(
					screen.queryByRole("link", { name: /Rewind/ })
				).not.toBeInTheDocument();
			});
		});

		it("shows the recent activity when the feed is visible", async () => {
			await renderProfile({ data: profile() });

			expect(
				await screen.findByRole("heading", { name: "Recent activity" })
			).toBeInTheDocument();
			expect(
				screen.getByText(/completed/, { selector: "p" })
			).toHaveTextContent(/completed\s*Hades/);
		});

		it("hides the recent activity from visitors when the feed is hidden", async () => {
			await renderProfile({
				data: profile({ access: { ...openAccess, feed: false } })
			});

			await screen.findByLabelText("Profile stats");
			expect(
				screen.queryByRole("heading", { name: "Recent activity" })
			).not.toBeInTheDocument();
		});

		it("hides the recent activity when the feed is visible but empty", async () => {
			await renderProfile({ data: profile({ recentActivity: [] }) });

			await screen.findByLabelText("Profile stats");
			expect(
				screen.queryByRole("heading", { name: "Recent activity" })
			).not.toBeInTheDocument();
		});
	});

	describe("signed-out visitor", () => {
		it("sees the sign-up call to action and a login link instead of Follow", async () => {
			await renderProfile({ data: profile() });

			expect(
				await screen.findByText("Build a library like Ada Lovelace's")
			).toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: "Join the closed beta" })
			).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: /Follow/ })
			).not.toBeInTheDocument();
		});

		it("does not compare libraries", async () => {
			await renderProfile({ data: profile() });

			await screen.findByLabelText("Profile stats");
			expect(getComparison).not.toHaveBeenCalled();
			expect(
				screen.queryByRole("heading", { name: /In common/ })
			).not.toBeInTheDocument();
		});
	});

	describe("own profile", () => {
		it("offers editing instead of following and hides the sign-up pitch", async () => {
			await renderProfile({
				data: profile(),
				user: { id: "u-ada" }
			});

			expect(
				await screen.findByRole("link", { name: /Edit profile/ })
			).toHaveAttribute("href", "/settings/profile");
			expect(
				screen.queryByRole("button", { name: /Follow/ })
			).not.toBeInTheDocument();
			expect(
				screen.queryByText(/Build a library like/)
			).not.toBeInTheDocument();
		});

		it("does not compare the owner with themselves", async () => {
			await renderProfile({
				data: profile(),
				user: { id: "u-ada" }
			});

			await screen.findByLabelText("Profile stats");
			expect(getComparison).not.toHaveBeenCalled();
		});

		it("keeps the activity section even if the feed is hidden from others", async () => {
			await renderProfile({
				data: profile({
					access: { ...openAccess, feed: false },
					recentActivity: []
				}),
				user: { id: "u-ada" }
			});

			expect(
				await screen.findByText("No recent activity to show.")
			).toBeInTheDocument();
		});
	});

	describe("signed-in visitor", () => {
		const visitor = { id: "u-grace" };

		it("compares the visitor's library with the owner's, completed games first", async () => {
			getComparison.mockReturnValue(
				of({
					inCommon: [
						{
							id: "g1",
							code: "hades",
							title: "Hades",
							backgroundUrl: null
						}
					],
					counts: { inCommon: 7 }
				})
			);
			await renderProfile({ data: profile(), user: visitor });

			expect(
				await screen.findByRole("link", { name: /See all 7/ })
			).toHaveAttribute("href", "/user/ada/in-common?by=completed");
			expect(getComparison).toHaveBeenCalledWith("ada", "completed", {
				limit: 12
			});
		});

		it("tells the visitor the comparison is private when the API denies it", async () => {
			getComparison.mockReturnValue(throwError(() => ({ status: 403 })));
			await renderProfile({ data: profile(), user: visitor });

			expect(
				await screen.findByText(
					"This part of their library is private."
				)
			).toBeInTheDocument();
		});

		it("shows an empty comparison, not a private one, on other errors", async () => {
			getComparison.mockReturnValue(throwError(() => ({ status: 500 })));
			await renderProfile({ data: profile(), user: visitor });

			expect(
				await screen.findByText(/Nothing in common here yet/)
			).toBeInTheDocument();
		});

		it("reloads the comparison for the other dimension", async () => {
			const user = userEvent.setup();
			await renderProfile({ data: profile(), user: visitor });
			await screen.findByRole("radio", { name: "To play" });
			getComparison.mockClear();

			await user.click(screen.getByRole("radio", { name: "To play" }));

			expect(getComparison).toHaveBeenCalledWith("ada", "not_started", {
				limit: 12
			});
		});

		it("follows a public profile and counts the new follower", async () => {
			const user = userEvent.setup();
			follow.mockReturnValue(
				of({ status: "accepted", targetId: "u-ada" })
			);
			await renderProfile({ data: profile(), user: visitor });

			await user.click(
				await screen.findByRole("button", { name: /Follow$/ })
			);

			expect(follow).toHaveBeenCalledWith("ada");
			expect(
				await screen.findByRole("button", { name: /Following/ })
			).toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: /4\s*followers/ })
			).toBeInTheDocument();
		});

		it("shows Requested when following needs the owner's approval", async () => {
			const user = userEvent.setup();
			follow.mockReturnValue(
				of({ status: "pending", targetId: "u-ada" })
			);
			await renderProfile({ data: profile(), user: visitor });

			await user.click(
				await screen.findByRole("button", { name: /Follow$/ })
			);

			expect(
				await screen.findByRole("button", { name: /Requested/ })
			).toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: /3\s*followers/ })
			).toBeInTheDocument();
		});

		it("asks for confirmation before unfollowing and unfollows once confirmed", async () => {
			const user = userEvent.setup();
			unfollow.mockReturnValue(of({}));
			await renderProfile({
				data: profile({ isFollowing: true }),
				user: visitor
			});

			await user.click(
				await screen.findByRole("button", { name: /Following/ })
			);
			expect(unfollow).not.toHaveBeenCalled();
			expect(
				await screen.findByText("Unfollow @ada?")
			).toBeInTheDocument();

			await user.click(screen.getByRole("button", { name: "Unfollow" }));

			expect(unfollow).toHaveBeenCalledWith("ada");
			expect(
				await screen.findByRole("button", { name: /Follow$/ })
			).toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: /2\s*followers/ })
			).toBeInTheDocument();
			await waitFor(() =>
				expect(
					screen.queryByText("Unfollow @ada?")
				).not.toBeInTheDocument()
			);
		});

		it("keeps following when the visitor cancels the confirmation", async () => {
			const user = userEvent.setup();
			await renderProfile({
				data: profile({ isFollowing: true }),
				user: visitor
			});

			await user.click(
				await screen.findByRole("button", { name: /Following/ })
			);
			await user.click(
				await screen.findByRole("button", { name: "Cancel" })
			);

			expect(unfollow).not.toHaveBeenCalled();
			expect(
				screen.getByRole("button", { name: /Following/ })
			).toBeInTheDocument();
		});

		it("keeps the state when following fails", async () => {
			const user = userEvent.setup();
			follow.mockReturnValue(throwError(() => ({ status: 500 })));
			await renderProfile({ data: profile(), user: visitor });

			await user.click(
				await screen.findByRole("button", { name: /Follow$/ })
			);

			expect(follow).toHaveBeenCalled();
			expect(
				await screen.findByRole("button", { name: /Follow$/ })
			).toBeEnabled();
			expect(
				screen.getByRole("link", { name: /3\s*followers/ })
			).toBeInTheDocument();
		});
	});

	describe("share", () => {
		it("copies the profile link when the browser cannot share", async () => {
			const user = userEvent.setup();
			const writeText = vi.fn().mockResolvedValue(undefined);
			vi.stubGlobal("navigator", {
				...navigator,
				share: undefined,
				clipboard: { writeText }
			});
			await renderProfile({ data: profile() });

			await user.click(
				await screen.findByRole("button", { name: "Share profile" })
			);

			await waitFor(() => expect(writeText).toHaveBeenCalled());
			expect(toast.success).toHaveBeenCalledWith("Profile link copied.");
		});
	});
});
