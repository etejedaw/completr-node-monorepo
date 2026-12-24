import * as activityService from "../../activity/activity.service";
import { findTaggedGamesByActivity } from "../../activity/services/tag-activities.service";
import * as backlogService from "../../backlog/backlog.service";
import * as backlogProfileService from "../../backlog/services/backlog-profile.service";
import * as backlogStatsService from "../../backlog/services/backlog-stats.service";
import { type RequestUser } from "../../common/interfaces/request-user.interface";
import { type PaginatedSearchQuery } from "../../common/schemas/paginated-search-query.schema";
import { type PaginationQuery } from "../../common/schemas/pagination-query.schema";
import * as favoritesService from "../../favorites/favorites.service";
import * as franchiseService from "../../franchises/franchises.service";
import * as gameShelfService from "../../game-shelf/game-shelf.service";
import * as listFollowersService from "../../list-followers/list-followers.service";
import * as listsService from "../../lists/lists.service";
import { findFullPremiumUserIds } from "../../premium-access/services/premium-access.service";
import * as reviewsService from "../../reviews/reviews.service";
import * as userFollowRequestsService from "../../user-follow-requests/user-follow-requests.service";
import * as userFollowersService from "../../user-followers/user-followers.service";
import { type ConnectionKind } from "../../user-followers/user-followers.types";
import * as wishlistService from "../../wishlist/wishlist.service";
import {
	PROFILE_ACTIVITY_LIMIT,
	PROFILE_BACKLOG_PREVIEW_LIMIT
} from "../constants/user-limits.constants";
import { type VisibilitySection } from "../constants/visibility.constants";
import * as usersServiceError from "../errors/users.service-error";
import { canView, resolveSectionAccess } from "../helpers/visibility.helper";
import { type ComparisonDimension } from "../schemas/comparison-query.schema";
import { type UserListsQuery } from "../schemas/user-lists-query.schema";
import { type User } from "../user.model";
import {
	type BacklogStatusCounts,
	type ComparisonGameEntry,
	type ComparisonOptions,
	type FullUserProfile,
	type RestrictedUserProfile,
	type UserComparisonBundle,
	type UserCompletionsBundle,
	type UserConnectionCardsBundle,
	type UserFollowingListsBundle,
	type UserFranchisesBundle,
	type UserHighlightsBundle,
	type UserListDetailBundle,
	type UserListsBundle,
	type UserReviewsBundle
} from "../users.interface";
import {
	type GameEntryRow,
	type SectionAccess,
	type UserProfileResult
} from "../users.types";
import * as userCardsService from "./user-cards.service";
import * as usersService from "./users.service";

const EMPTY_BACKLOG_STATS: BacklogStatusCounts = {
	not_started: 0,
	playing: 0,
	completed: 0,
	abandoned: 0,
	endless: 0,
	total: 0
};

export async function getProfileByUsername(
	viewerId: string | undefined,
	username: string
): Promise<UserProfileResult> {
	const user = await usersService.findUserByUsername(username);
	if (!user) throw usersServiceError.notFoundError();

	const isSelf = viewerId === user.id;
	const access = await resolveSectionAccess(viewerId, user);

	if (!access.profile) return buildRestrictedProfile(viewerId, user);

	return buildFullProfile(viewerId, user, isSelf, access);
}

async function buildRestrictedProfile(
	viewerId: string | undefined,
	user: User
): Promise<RestrictedUserProfile> {
	const [followerCount, followingCount, isFollowing, hasPendingRequest] =
		await Promise.all([
			userFollowersService.getFollowerCount(user.id),
			userFollowersService.getFollowingCount(user.id),
			viewerId
				? userFollowersService.isFollowing(viewerId, user.id)
				: Promise.resolve(false),
			viewerId
				? userFollowRequestsService.hasOutgoingRequest(
						viewerId,
						user.id
					)
				: Promise.resolve(false)
		]);

	return {
		kind: "restricted",
		user,
		followerCount,
		followingCount,
		isFollowing,
		hasPendingRequest
	};
}

async function buildFullProfile(
	viewerId: string | undefined,
	user: User,
	isSelf: boolean,
	access: SectionAccess
): Promise<FullUserProfile> {
	const userId = user.id;
	const {
		backlog: canViewBacklog,
		list: canViewLists,
		feed: canViewFeed
	} = access;

	const [
		backlogResult,
		backlogStats,
		listsTotal,
		recentActivity,
		followerCount,
		followingCount,
		isFollowing
	] = await Promise.all([
		loadBacklog(userId, isSelf, canViewBacklog),
		loadBacklogStats(userId, isSelf, canViewBacklog),
		canViewLists
			? listsService.countListsByUserId(userId, !isSelf)
			: Promise.resolve(0),
		canViewFeed
			? activityService.getUserActivity(userId, PROFILE_ACTIVITY_LIMIT, {
					viewerId,
					includeSocial: isSelf,
					includePlatinums: access.platinum
				})
			: Promise.resolve([]),
		userFollowersService.getFollowerCount(userId),
		userFollowersService.getFollowingCount(userId),
		viewerId && !isSelf
			? userFollowersService.isFollowing(viewerId, userId)
			: Promise.resolve(false)
	]);
	const [activityPremiumUserIds, activityTaggedGames] = await Promise.all([
		findFullPremiumUserIds([
			user,
			...recentActivity.flatMap(activity =>
				[activity.User, activity.ActivityUser?.TargetUser].filter(
					activityUser => activityUser !== undefined
				)
			)
		]),
		findTaggedGamesByActivity(recentActivity, viewerId)
	]);

	return {
		kind: "full",
		user,
		hasPremium: activityPremiumUserIds.has(user.id),
		isSelf,
		backlogs: backlogResult.rows.map(b => b.get({ plain: true })),
		backlogTotal: backlogResult.total,
		backlogStats,
		listsTotal,
		recentActivity,
		activityPremiumUserIds,
		activityTaggedGames,
		followerCount,
		followingCount,
		isFollowing,
		access
	};
}

async function loadBacklog(
	userId: string,
	isSelf: boolean,
	canViewBacklog: boolean
) {
	const filters = { limit: PROFILE_BACKLOG_PREVIEW_LIMIT };
	if (isSelf) return backlogService.findBacklogByUserId(userId, filters);
	if (canViewBacklog)
		return backlogService.findPublicBacklogByUserId(userId, filters);
	return { rows: [], total: 0 };
}

async function loadBacklogStats(
	userId: string,
	isSelf: boolean,
	canViewBacklog: boolean
): Promise<BacklogStatusCounts> {
	if (!canViewBacklog) return EMPTY_BACKLOG_STATS;
	return backlogStatsService.countBacklogByStatus(userId, !isSelf);
}

export async function requireVisibleUser(
	viewerId: string | undefined,
	username: string,
	sections: VisibilitySection[]
): Promise<User> {
	const user = await usersService.findUserByUsername(username);
	if (!user) throw usersServiceError.notFoundError();

	for (const section of sections) {
		if (!(await canView(viewerId, user, section)))
			throw usersServiceError.privateError();
	}
	return user;
}

export async function getListsForUsername(
	viewer: RequestUser | undefined,
	username: string,
	query: UserListsQuery = {}
): Promise<UserListsBundle> {
	const user = await requireVisibleUser(viewer?.id, username, [
		"profile",
		"list"
	]);
	const isSelf = viewer?.id === user.id;

	const { lists, total } =
		isSelf && viewer
			? await listsService.findListsByUserId(viewer, query)
			: await listsService.findPublicListsByUserId(user.id, query);

	const listIds = lists.map(list => list.id);
	const [followerCounts, progressByList] = await Promise.all([
		listsService.getListFollowerCounts(listIds),
		listsService.getListsProgress(listIds, user.id)
	]);
	const enriched = lists.map(list => ({
		list,
		followerCount: followerCounts.get(list.id) ?? 0,
		progress: progressByList.get(list.id) ?? { completed: 0, total: 0 }
	}));

	return { lists: enriched, total };
}

export async function getFollowingListsForUsername(
	viewerId: string | undefined,
	username: string,
	query: UserListsQuery
): Promise<UserFollowingListsBundle> {
	const user = await requireVisibleUser(viewerId, username, ["profile"]);

	const { rows, total } =
		await listFollowersService.getFollowingListsPaginated(
			user.id,
			viewerId,
			query
		);

	const followingLists = rows.map(f => f.List);
	return { followingLists, total };
}

export async function getListDetailForUsername(
	viewerId: string | undefined,
	username: string,
	listId: string
): Promise<UserListDetailBundle> {
	const user = await requireVisibleUser(viewerId, username, ["profile"]);
	const isSelf = viewerId === user.id;

	const list = await listsService.findListById(listId);
	if (
		!list ||
		list.userId !== user.id ||
		!(isSelf || (list.isPublic && (await canView(viewerId, user, "list"))))
	)
		throw usersServiceError.listNotFoundError();

	const listPlain = list.get({ plain: true });
	const canSeeProgress = await canView(viewerId, user, "backlog");
	const publicOnly = !isSelf;
	const gameIds = (list.ListItems ?? []).map(i => i.gameId);

	const [followerCount, isFollowing, backlogSummaryMap, progress] =
		await Promise.all([
			listsService.getFollowerCount(listId),
			viewerId
				? listsService.getIsFollowing(listId, viewerId)
				: Promise.resolve(false),
			canSeeProgress
				? listsService.getBacklogSummaryMap(
						gameIds,
						user.id,
						publicOnly
					)
				: Promise.resolve(undefined),
			canSeeProgress
				? listsService.getListProgress(listId, user.id, publicOnly)
				: Promise.resolve(null)
		]);

	return {
		profileUser: { username: user.username, name: user.name },
		listPlain,
		aggregates: { followerCount, isFollowing, backlogSummaryMap, progress }
	};
}

export async function getHighlightsForUsername(
	viewerId: string | undefined,
	username: string,
	options: { year?: number; month?: number }
): Promise<UserHighlightsBundle> {
	const user = await requireVisibleUser(viewerId, username, [
		"profile",
		"backlog"
	]);
	const isSelf = viewerId === user.id;

	const highlights = await backlogProfileService.findHighlightsByUserId(
		user.id,
		isSelf,
		options
	);
	return { isSelf, highlights };
}

export async function getCompletionsForUsername(
	viewerId: string | undefined,
	username: string,
	pagination: PaginationQuery
): Promise<UserCompletionsBundle> {
	const user = await requireVisibleUser(viewerId, username, [
		"profile",
		"backlog"
	]);
	const isSelf = viewerId === user.id;

	const { rows, total } =
		await backlogProfileService.findCompletionsByUserIdPaginated(
			user.id,
			isSelf,
			{
				limit: pagination.limit,
				offset: pagination.offset
			}
		);

	const plainRows = rows.map(r => r.get({ plain: true }));
	const gameIds = plainRows
		.map(r => r.Game?.id)
		.filter((id): id is string => Boolean(id));
	const reviewMap = await reviewsService.findReviewContentByUserAndGameIds(
		user.id,
		gameIds
	);

	return { isSelf, rows: plainRows, reviewMap, total };
}

const COMPARISON_SECTION: Record<ComparisonDimension, VisibilitySection> = {
	completed: "backlog",
	playing: "backlog",
	not_started: "backlog",
	shelf: "shelf",
	favorites: "favorite",
	wishlist: "wishlist"
};

function loadComparisonEntries(
	userId: string,
	by: ComparisonDimension,
	publicOnly: boolean,
	gameIds?: string[]
): Promise<GameEntryRow[]> {
	switch (by) {
		case "completed":
		case "playing":
		case "not_started":
			return backlogProfileService.findGameEntriesByStatus(
				userId,
				by,
				publicOnly,
				gameIds
			);
		case "shelf":
			return gameShelfService.findGameEntriesByUserId(
				userId,
				publicOnly,
				gameIds
			);
		case "favorites":
			return favoritesService.findGameEntriesByUserId(userId, gameIds);
		case "wishlist":
			return wishlistService.findGameEntriesByUserId(userId, gameIds);
	}
}

function toEntryMap(rows: GameEntryRow[]): Map<string, ComparisonGameEntry> {
	const map = new Map<string, ComparisonGameEntry>();
	for (const row of rows) {
		if (!row.Game || map.has(row.gameId)) continue;
		map.set(row.gameId, {
			id: row.Game.id,
			code: row.Game.code,
			title: row.Game.title,
			coverUrl: row.Game.coverUrl,
			backgroundUrl: row.Game.backgroundUrl
		});
	}
	return map;
}

const buildEmptyComparison = (
	by: ComparisonDimension
): UserComparisonBundle => ({
	by,
	inCommon: [],
	onlyViewer: [],
	onlyTarget: [],
	counts: { inCommon: 0, onlyViewer: 0, onlyTarget: 0 }
});

function paginate(
	entries: ComparisonGameEntry[],
	limit: number | undefined,
	offset: number
): ComparisonGameEntry[] {
	if (limit === undefined && offset === 0) return entries;
	const end = limit === undefined ? undefined : offset + limit;
	return entries.slice(offset, end);
}

export async function getComparisonForUsername(
	viewer: RequestUser,
	username: string,
	by: ComparisonDimension,
	options: ComparisonOptions
): Promise<UserComparisonBundle> {
	const user = await usersService.findUserByUsername(username);
	if (!user) throw usersServiceError.notFoundError();

	if (user.id === viewer.id) return buildEmptyComparison(by);

	const section = COMPARISON_SECTION[by];
	const [okProfile, okSection] = await Promise.all([
		canView(viewer.id, user, "profile"),
		canView(viewer.id, user, section)
	]);
	if (!okProfile || !okSection) throw usersServiceError.privateError();

	const viewerMap = toEntryMap(
		await loadComparisonEntries(viewer.id, by, false)
	);
	const viewerGameIds = [...viewerMap.keys()];

	const targetMap = await loadTargetMap(user.id, by, viewerGameIds, options);

	const inCommon: ComparisonGameEntry[] = [];
	const onlyViewer: ComparisonGameEntry[] = [];
	for (const [gameId, entry] of viewerMap) {
		if (targetMap.has(gameId)) inCommon.push(entry);
		else if (options.includeOnlyViewer) onlyViewer.push(entry);
	}

	const onlyTarget: ComparisonGameEntry[] = [];
	if (options.includeOnlyTarget) {
		for (const [gameId, entry] of targetMap) {
			if (!viewerMap.has(gameId)) onlyTarget.push(entry);
		}
	}

	const { limit, offset } = options;
	return {
		by,
		inCommon: paginate(inCommon, limit, offset),
		onlyViewer: paginate(onlyViewer, limit, offset),
		onlyTarget: paginate(onlyTarget, limit, offset),
		counts: {
			inCommon: inCommon.length,
			onlyViewer: onlyViewer.length,
			onlyTarget: onlyTarget.length
		}
	};
}

async function loadTargetMap(
	targetId: string,
	by: ComparisonDimension,
	viewerGameIds: string[],
	options: ComparisonOptions
): Promise<Map<string, ComparisonGameEntry>> {
	if (options.includeOnlyTarget) {
		return toEntryMap(await loadComparisonEntries(targetId, by, true));
	}
	if (viewerGameIds.length === 0) return new Map();
	return toEntryMap(
		await loadComparisonEntries(targetId, by, true, viewerGameIds)
	);
}

export async function getFranchisesForUsername(
	viewer: RequestUser | undefined,
	username: string
): Promise<UserFranchisesBundle> {
	const user = await requireVisibleUser(viewer?.id, username, [
		"profile",
		"franchise"
	]);

	const franchises = await franchiseService.findTrackedFranchises(user.id);
	return { franchises, total: franchises.length };
}

export async function getReviewsForUsername(
	viewerId: string | undefined,
	username: string,
	pagination: PaginationQuery
): Promise<UserReviewsBundle> {
	const user = await requireVisibleUser(viewerId, username, ["profile"]);

	const { rows, count } = await reviewsService.findReviewsByUserIdPaginated(
		user.id,
		{ limit: pagination.limit, offset: pagination.offset }
	);
	const reviewsPlain = rows.map(r => r.get({ plain: true }));

	const pairs = reviewsPlain
		.filter(r => r.Game)
		.map(r => ({ userId: user.id, gameId: r.Game.id }));
	const durationMap =
		await backlogService.findLatestCompletedDurations(pairs);

	return { user, reviewsPlain, durationMap, total: count };
}

export async function getConnectionCardsForUsername(
	viewerId: string | undefined,
	username: string,
	kind: ConnectionKind,
	query: PaginatedSearchQuery
): Promise<UserConnectionCardsBundle> {
	const user = await requireVisibleUser(viewerId, username, ["profile"]);
	const { users, total } = await userFollowersService.getConnections(
		user.id,
		kind,
		query
	);
	const cards = await userCardsService.buildUserCards(viewerId, users);
	return { cards, total };
}
