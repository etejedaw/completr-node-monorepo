import { inject } from "@angular/core";
import { Router, type Routes } from "@angular/router";

import { adminGuard } from "./core/guards/admin.guard";
import { authGuard } from "./core/guards/auth.guard";
import { betaSignupRedirectGuard } from "./core/guards/beta-signup-redirect.guard";
import { guestGuard } from "./core/guards/guest.guard";
import { guestMatch } from "./core/guards/guest.match";
import { moderatorGuard } from "./core/guards/moderator.guard";
import { rootRedirect } from "./core/guards/root-redirect";
import { selfProfileRedirect } from "./core/guards/self-profile-redirect.guard";
import { tokenQueryGuard } from "./core/guards/token-query.guard";
import { EXTERNAL_LINK_SOURCES } from "./features/games/game-detail/game-external-links";

const privacyRoute = {
	path: "privacy",
	loadComponent: () =>
		import("./features/legal/privacy/privacy").then(m => m.Privacy)
};

const publicProfileRoutes: Routes = [
	{
		path: "user/:username",
		loadComponent: () =>
			import("./features/public-profile/public-profile").then(
				m => m.PublicProfileComponent
			)
	},
	{
		path: "user/:username/backlog",
		loadComponent: () =>
			import("./features/public-profile/user-backlog/user-backlog").then(
				m => m.UserBacklog
			)
	},
	{
		path: "user/:username/favorites",
		loadComponent: () =>
			import("./features/public-profile/user-favorites/user-favorites").then(
				m => m.UserFavorites
			)
	},
	{
		path: "user/:username/queue",
		loadComponent: () =>
			import("./features/public-profile/user-queue/user-queue").then(
				m => m.UserQueue
			)
	},
	{
		path: "user/:username/wishlist",
		loadComponent: () =>
			import("./features/public-profile/user-wishlist/user-wishlist").then(
				m => m.UserWishlist
			)
	},
	{
		path: "user/:username/game-shelf",
		loadComponent: () =>
			import("./features/public-profile/user-game-shelf/user-game-shelf").then(
				m => m.UserGameShelf
			)
	},
	{
		path: "user/:username/platinums",
		loadComponent: () =>
			import("./features/public-profile/user-platinums/user-platinums").then(
				m => m.UserPlatinums
			)
	},
	{
		path: "user/:username/lists",
		loadComponent: () =>
			import("./features/public-profile/user-lists/user-lists").then(
				m => m.UserLists
			)
	},
	{
		path: "user/:username/reviews",
		loadComponent: () =>
			import("./features/public-profile/user-reviews/user-reviews").then(
				m => m.UserReviews
			)
	},
	{
		path: "user/:username/tags/:code",
		loadComponent: () =>
			import("./features/public-profile/user-tag-games/user-tag-games").then(
				m => m.UserTagGames
			)
	},
	{
		path: "user/:username/completions",
		redirectTo: ({ params }) =>
			inject(Router).createUrlTree(
				["/user", params["username"], "backlog"],
				{ queryParams: { status: "completed" } }
			)
	},
	{
		path: "user/:username/followers",
		data: { kind: "followers" },
		loadComponent: () =>
			import("./features/public-profile/user-connections/user-connections").then(
				m => m.UserConnections
			)
	},
	{
		path: "user/:username/following",
		data: { kind: "following" },
		loadComponent: () =>
			import("./features/public-profile/user-connections/user-connections").then(
				m => m.UserConnections
			)
	},
	{
		path: "user/:username/rewind",
		loadComponent: () =>
			import("./features/rewind/rewind-archive/rewind-archive").then(
				m => m.RewindArchive
			)
	},
	{
		path: "user/:username/rewind/:year",
		loadComponent: () =>
			import("./features/rewind/rewind-detail/rewind-detail").then(
				m => m.RewindDetail
			)
	},
	{
		path: "user/:username/in-common",
		loadComponent: () =>
			import("./features/public-profile/user-in-common/user-in-common").then(
				m => m.UserInCommon
			)
	}
];

const externalGameRoutes: Routes = Object.keys(EXTERNAL_LINK_SOURCES).map(
	source => ({
		path: `games/${source}/:externalId`,
		data: { source },
		loadComponent: () =>
			import("./features/games/external-game/external-game").then(
				m => m.ExternalGame
			)
	})
);

export const routes: Routes = [
	{
		path: "login",
		canActivate: [guestGuard],
		loadComponent: () =>
			import("./features/auth/login/login").then(m => m.Login)
	},
	{
		path: "forgot-password",
		canActivate: [guestGuard],
		loadComponent: () =>
			import("./features/auth/forgot-password/forgot-password").then(
				m => m.ForgotPassword
			)
	},
	{
		path: "reset-password",
		canActivate: [tokenQueryGuard],
		loadComponent: () =>
			import("./features/auth/reset-password/reset-password").then(
				m => m.ResetPassword
			)
	},
	{
		path: "accept-invite",
		canActivate: [tokenQueryGuard],
		loadComponent: () =>
			import("./features/auth/accept-invite/accept-invite").then(
				m => m.AcceptInvite
			)
	},
	{
		path: "register",
		canActivate: [betaSignupRedirectGuard],
		children: []
	},
	{
		path: "user/:username/lists/:id",
		redirectTo: ({ params }) =>
			`/lists/${params["id"]}?from=${params["username"]}`
	},
	{
		path: "",
		pathMatch: "full",
		redirectTo: rootRedirect
	},
	{
		path: "",
		canMatch: [guestMatch],
		loadComponent: () =>
			import("./layout/guest-shell/guest-shell").then(m => m.GuestShell),
		children: [...publicProfileRoutes, privacyRoute]
	},
	{
		path: "",
		canActivate: [authGuard],
		loadComponent: () => import("./layout/layout").then(m => m.Layout),
		children: [
			...publicProfileRoutes,
			privacyRoute,
			{
				path: "feed",
				loadComponent: () =>
					import("./features/feed/feed-page").then(m => m.FeedPage)
			},
			{
				path: "backlog",
				loadComponent: () =>
					import("./features/backlog/backlog-list/backlog-list").then(
						m => m.BacklogList
					)
			},
			{
				path: "saved-views",
				loadComponent: () =>
					import("./features/backlog/saved-filters-view/saved-filters-view").then(
						m => m.SavedFiltersView
					)
			},
			{
				path: "games",
				loadComponent: () =>
					import("./features/games/games-browse/games-browse").then(
						m => m.GamesBrowse
					)
			},
			{
				path: "users",
				loadComponent: () =>
					import("./features/users-discover/users-discover").then(
						m => m.UsersDiscover
					)
			},
			{
				path: "help",
				loadComponent: () =>
					import("./features/help/help-page").then(m => m.HelpPage)
			},
			{
				path: "about",
				loadComponent: () =>
					import("./features/about/about-page").then(m => m.AboutPage)
			},
			{
				path: "whats-new",
				loadComponent: () =>
					import("./features/whats-new/whats-new-page").then(
						m => m.WhatsNewPage
					)
			},
			{
				path: "genres/:code",
				redirectTo: ({ params }) => `/games?genres=${params["code"]}`
			},
			...externalGameRoutes,
			{
				path: "games/:code",
				loadComponent: () =>
					import("./features/games/game-detail/game-detail").then(
						m => m.GameDetail
					)
			},
			{
				path: "franchises",
				loadComponent: () =>
					import("./features/franchises/franchise-overview/franchise-overview").then(
						m => m.FranchiseOverview
					)
			},
			{
				path: "franchises/:code",
				loadComponent: () =>
					import("./features/franchises/franchise-detail/franchise-detail").then(
						m => m.FranchiseDetail
					)
			},
			{
				path: "game-shelf",
				loadComponent: () =>
					import("./features/game-shelf/game-shelf-list/game-shelf-list").then(
						m => m.GameShelfList
					)
			},
			{
				path: "lists",
				loadComponent: () =>
					import("./features/lists/list-overview/list-overview").then(
						m => m.ListOverview
					)
			},
			{
				path: "lists/:id",
				loadComponent: () =>
					import("./features/lists/list-detail/list-detail").then(
						m => m.ListDetail
					)
			},
			{
				path: "queue",
				loadComponent: () =>
					import("./features/queue/queue-view/queue-view").then(
						m => m.QueueView
					)
			},
			{
				path: "wishlist",
				loadComponent: () =>
					import("./features/wishlist/wishlist-view/wishlist-view").then(
						m => m.WishlistView
					)
			},
			{
				path: "favorites",
				loadComponent: () =>
					import("./features/favorites/favorites-view/favorites-view").then(
						m => m.FavoritesView
					)
			},
			{
				path: "platinums",
				loadComponent: () =>
					import("./features/platinum/platinum-list/platinum-list").then(
						m => m.PlatinumList
					)
			},
			{
				path: "profile",
				canActivate: [selfProfileRedirect],
				children: []
			},
			{
				path: "settings",
				loadComponent: () =>
					import("./features/settings/settings-shell/settings-shell").then(
						m => m.SettingsShell
					),
				children: [
					{ path: "", redirectTo: "profile", pathMatch: "full" },
					{
						path: "profile",
						loadComponent: () =>
							import("./features/settings/settings-profile/settings-profile").then(
								m => m.SettingsProfile
							)
					},
					{
						path: "privacy",
						loadComponent: () =>
							import("./features/settings/settings-privacy/settings-privacy").then(
								m => m.SettingsPrivacy
							)
					},
					{
						path: "appearance",
						loadComponent: () =>
							import("./features/settings/settings-appearance/settings-appearance").then(
								m => m.SettingsAppearance
							)
					},
					{
						path: "security",
						loadComponent: () =>
							import("./features/settings/settings-security/settings-security").then(
								m => m.SettingsSecurity
							)
					},
					{
						path: "import",
						loadComponent: () =>
							import("./features/settings/settings-import/settings-import").then(
								m => m.SettingsImport
							)
					},
					{
						path: "import/:importId",
						loadComponent: () =>
							import("./features/settings/settings-import/settings-import-detail").then(
								m => m.SettingsImportDetail
							)
					},
					{
						path: "data",
						loadComponent: () =>
							import("./features/settings/settings-data/settings-data").then(
								m => m.SettingsData
							)
					}
				]
			},
			{
				path: "tags",
				loadComponent: () =>
					import("./features/tags/tags-page/tags-page")
			},
			{
				path: "tags/:code",
				loadComponent: () =>
					import("./features/tags/tag-games/tag-games").then(
						m => m.TagGames
					)
			},
			{
				path: "admin/users",
				canActivate: [adminGuard],
				loadComponent: () =>
					import("./features/admin/admin-users/admin-users").then(
						m => m.AdminUsers
					)
			},
			{
				path: "admin/games",
				canActivate: [moderatorGuard],
				loadComponent: () =>
					import("./features/admin/admin-games/admin-games").then(
						m => m.AdminGames
					)
			},
			{
				path: "admin/franchises",
				canActivate: [moderatorGuard],
				loadComponent: () =>
					import("./features/admin/admin-franchises/admin-franchises").then(
						m => m.AdminFranchises
					)
			},
			{
				path: "admin/reports",
				canActivate: [moderatorGuard],
				loadComponent: () =>
					import("./features/admin/admin-reports/admin-reports").then(
						m => m.AdminReports
					)
			},
			{
				path: "admin/audit",
				canActivate: [adminGuard],
				loadComponent: () =>
					import("./features/admin/admin-audit/admin-audit").then(
						m => m.AdminAudit
					)
			},
			{
				path: "admin/jobs",
				canActivate: [adminGuard],
				loadComponent: () =>
					import("./features/admin/admin-jobs/admin-jobs").then(
						m => m.AdminJobs
					)
			},
			{
				path: "admin/promotions",
				canActivate: [adminGuard],
				loadComponent: () =>
					import("./features/admin/admin-promotions/admin-promotions").then(
						m => m.AdminPromotions
					)
			},
			{
				path: "admin/rewind",
				canActivate: [adminGuard],
				loadComponent: () =>
					import("./features/admin/admin-rewind/admin-rewind").then(
						m => m.AdminRewind
					)
			},
			{
				path: "403",
				loadComponent: () =>
					import("./features/error-pages/forbidden").then(
						m => m.Forbidden
					)
			},
			{
				path: "404",
				loadComponent: () =>
					import("./features/error-pages/not-found").then(
						m => m.NotFound
					)
			},
			{
				path: "**",
				loadComponent: () =>
					import("./features/error-pages/not-found").then(
						m => m.NotFound
					)
			}
		]
	}
];
