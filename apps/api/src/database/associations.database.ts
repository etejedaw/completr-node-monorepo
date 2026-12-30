import { Activity } from "../activity/activity.model";
import { ActivityGame } from "../activity/targets/activity-game.model";
import { ActivityList } from "../activity/targets/activity-list.model";
import { ActivityTag } from "../activity/targets/activity-tag.model";
import { ActivityTagGame } from "../activity/targets/activity-tag-game.model";
import { ActivityUser } from "../activity/targets/activity-user.model";
import { AuditLog } from "../audit/audit.model";
import { PasswordResetToken } from "../auth/password-reset-token.model";
import { RefreshToken } from "../auth/refresh-token.model";
import { Backlog } from "../backlog/backlog.model";
import { BacklogProgress } from "../backlog-progress/backlog-progress.model";
import { CompilationItem } from "../compilation-items/compilation-item.model";
import { CoopRun } from "../coop-runs/coop-run.model";
import { DataRequest } from "../data-requests/data-request.model";
import { ExternalDataAttempt } from "../external-data-attempts/external-data-attempt.model";
import { Favorite } from "../favorites/favorite.model";
import { Franchise } from "../franchises/franchise.model";
import { UserFranchise } from "../franchises/user-franchise.model";
import { GameExternal } from "../game-external/game-external.model";
import { GameGenre } from "../game-genre/game-genre.model";
import { GamePlatform } from "../game-platform/game-platform.model";
import { GamePlatinum } from "../game-platinum/game-platinum.model";
import { GamePopularity } from "../game-popularity/game-popularity.model";
import { GameReport } from "../game-reports/game-report.model";
import { GameScore } from "../game-scores/game-score.model";
import { GameShelf } from "../game-shelf/game-shelf.model";
import { GameTime } from "../game-times/game-time.model";
import { Game } from "../games/game.model";
import { Genre } from "../genres/genres.model";
import { UserInvitation } from "../invitations/user-invitation.model";
import { LibraryImport } from "../library-imports/library-import.model";
import { LibraryImportRow } from "../library-imports/library-import-row.model";
import { ListFollower } from "../list-followers/list-follower.model";
import { ListItem } from "../list-items/list-item.model";
import { List } from "../lists/list.model";
import { MoodTagMeta } from "../mood-tags/mood-tag-meta.model";
import { UserGameTag } from "../mood-tags/user-game-tag.model";
import { Platform } from "../platforms/platform.model";
import { PremiumGrant } from "../premium-access/premium-grant.model";
import { Queue } from "../queue/queue.model";
import { Review } from "../reviews/review.model";
import { Rewind } from "../rewind/rewind.model";
import { SavedFilter } from "../saved-filters/saved-filter.model";
import { ScoreSource } from "../score-sources/score-source.model";
import { UserFollowRequest } from "../user-follow-requests/user-follow-request.model";
import { UserFollower } from "../user-followers/user-follower.model";
import { User } from "../users/user.model";
import { Wishlist } from "../wishlist/wishlist.model";

export function setupAssociations() {
	gameDlc();
	gamePlatform();
	gameGenre();
	gameShelf();
	lists();
	listItems();
	listFollowers();
	backlog();
	backlogProgress();
	coopRuns();
	gameScores();
	gameTimes();
	gamePopularity();
	userGameTags();
	savedFilters();
	queue();
	wishlist();
	favorites();
	gamePlatinums();
	gameExternalIds();
	externalDataAttempts();
	scoreSources();
	refreshTokens();
	passwordResetTokens();
	userInvitations();
	gameReports();
	userFollowers();
	userFollowRequests();
	activities();
	auditLogs();
	reviews();
	compilations();
	franchises();
	rewinds();
	premiumGrants();
	dataRequests();
	libraryImports();
}

function libraryImports() {
	User.hasMany(LibraryImport, { foreignKey: "userId", onDelete: "CASCADE" });
	LibraryImport.belongsTo(User, { foreignKey: "userId" });

	LibraryImport.hasMany(LibraryImportRow, {
		foreignKey: "importId",
		onDelete: "CASCADE"
	});
	LibraryImportRow.belongsTo(LibraryImport, { foreignKey: "importId" });

	Game.hasMany(LibraryImportRow, {
		foreignKey: "gameId",
		onDelete: "SET NULL"
	});
	LibraryImportRow.belongsTo(Game, { foreignKey: "gameId" });

	GameShelf.hasMany(LibraryImportRow, {
		foreignKey: "gameShelfId",
		onDelete: "SET NULL"
	});
	LibraryImportRow.belongsTo(GameShelf, { foreignKey: "gameShelfId" });
}

function dataRequests() {
	User.hasMany(DataRequest, { foreignKey: "userId", onDelete: "SET NULL" });
	DataRequest.belongsTo(User, { foreignKey: "userId" });
	User.hasMany(DataRequest, {
		foreignKey: "resolvedById",
		as: "ResolvedDataRequests",
		onDelete: "SET NULL"
	});
	DataRequest.belongsTo(User, {
		foreignKey: "resolvedById",
		as: "ResolvedBy"
	});
}

function premiumGrants() {
	User.hasMany(PremiumGrant, { foreignKey: "userId", onDelete: "CASCADE" });
	PremiumGrant.belongsTo(User, { foreignKey: "userId" });
}

function rewinds() {
	User.hasMany(Rewind, { foreignKey: "userId", onDelete: "CASCADE" });
	Rewind.belongsTo(User, { foreignKey: "userId" });
}

function franchises() {
	Franchise.hasMany(Game, { foreignKey: "franchiseId" });
	Game.belongsTo(Franchise, { foreignKey: "franchiseId" });

	User.hasMany(UserFranchise, { foreignKey: "userId", onDelete: "CASCADE" });
	UserFranchise.belongsTo(User, { foreignKey: "userId" });
	Franchise.hasMany(UserFranchise, {
		foreignKey: "franchiseId",
		onDelete: "CASCADE"
	});
	UserFranchise.belongsTo(Franchise, { foreignKey: "franchiseId" });
}

function compilations() {
	Game.hasMany(CompilationItem, {
		foreignKey: "parentGameId",
		as: "CompilationItems",
		onDelete: "CASCADE"
	});
	Game.hasMany(CompilationItem, {
		foreignKey: "childGameId",
		as: "PartOfCompilations",
		onDelete: "CASCADE"
	});
	CompilationItem.belongsTo(Game, {
		foreignKey: "parentGameId",
		as: "ParentGame"
	});
	CompilationItem.belongsTo(Game, {
		foreignKey: "childGameId",
		as: "ChildGame"
	});
}

function reviews() {
	User.hasMany(Review, { foreignKey: "userId", onDelete: "CASCADE" });
	Review.belongsTo(User, { foreignKey: "userId" });
	Review.belongsTo(Game, { foreignKey: "gameId" });
}

function auditLogs() {
	User.hasMany(AuditLog, { foreignKey: "userId", onDelete: "SET NULL" });
	AuditLog.belongsTo(User, { foreignKey: "userId" });
}

function gameDlc() {
	Game.hasMany(Game, { foreignKey: "parentGameId", as: "Dlcs" });
	Game.belongsTo(Game, { foreignKey: "parentGameId", as: "ParentGame" });
}

function gamePlatform() {
	Platform.belongsToMany(Game, {
		through: GamePlatform,
		foreignKey: "platformId",
		otherKey: "gameId"
	});

	Game.belongsToMany(Platform, {
		through: GamePlatform,
		foreignKey: "gameId",
		otherKey: "platformId",
		onDelete: "CASCADE"
	});
}

function gameGenre() {
	Genre.belongsToMany(Game, {
		through: GameGenre,
		foreignKey: "genreId",
		otherKey: "gameId"
	});

	Game.belongsToMany(Genre, {
		through: GameGenre,
		foreignKey: "gameId",
		otherKey: "genreId",
		onDelete: "CASCADE"
	});
}

function gameShelf() {
	User.hasMany(GameShelf, { foreignKey: "userId", onDelete: "CASCADE" });
	GameShelf.belongsTo(User, { foreignKey: "userId" });

	Game.hasMany(GameShelf, { foreignKey: "gameId", onDelete: "CASCADE" });
	GameShelf.belongsTo(Game, { foreignKey: "gameId" });

	Platform.hasMany(GameShelf, { foreignKey: "platformId" });
	GameShelf.belongsTo(Platform, { foreignKey: "platformId" });
}

function lists() {
	User.hasMany(List, { foreignKey: "userId", onDelete: "CASCADE" });
	List.belongsTo(User, { foreignKey: "userId" });
}

function listItems() {
	List.hasMany(ListItem, { foreignKey: "listId" });
	ListItem.belongsTo(List, { foreignKey: "listId" });

	Game.hasMany(ListItem, { foreignKey: "gameId", onDelete: "CASCADE" });
	ListItem.belongsTo(Game, { foreignKey: "gameId" });
}

function listFollowers() {
	List.hasMany(ListFollower, { foreignKey: "listId" });
	ListFollower.belongsTo(List, { foreignKey: "listId" });

	User.hasMany(ListFollower, { foreignKey: "userId", onDelete: "CASCADE" });
	ListFollower.belongsTo(User, { foreignKey: "userId" });
}

function backlog() {
	User.hasMany(Backlog, { foreignKey: "userId", onDelete: "CASCADE" });
	Backlog.belongsTo(User, { foreignKey: "userId" });

	Game.hasMany(Backlog, { foreignKey: "gameId", onDelete: "CASCADE" });
	Backlog.belongsTo(Game, { foreignKey: "gameId" });

	Platform.hasMany(Backlog, { foreignKey: "platformId" });
	Backlog.belongsTo(Platform, { foreignKey: "platformId" });

	Backlog.belongsTo(Game, {
		foreignKey: "compilationGameId",
		as: "CompilationGame"
	});
}

function backlogProgress() {
	Backlog.hasMany(BacklogProgress, {
		foreignKey: "backlogId",
		onDelete: "CASCADE"
	});
	BacklogProgress.belongsTo(Backlog, { foreignKey: "backlogId" });
}

function coopRuns() {
	Game.hasMany(CoopRun, { foreignKey: "gameId", onDelete: "CASCADE" });
	CoopRun.belongsTo(Game, { foreignKey: "gameId" });
	CoopRun.hasMany(Backlog, { foreignKey: "coopRunId" });
	Backlog.belongsTo(CoopRun, { foreignKey: "coopRunId" });
}

function gameScores() {
	Game.hasMany(GameScore, { foreignKey: "gameId", onDelete: "CASCADE" });
	GameScore.belongsTo(Game, { foreignKey: "gameId" });
}

function gameTimes() {
	Game.hasMany(GameTime, { foreignKey: "gameId", onDelete: "CASCADE" });
	GameTime.belongsTo(Game, { foreignKey: "gameId" });
}

function gamePopularity() {
	Game.hasOne(GamePopularity, { foreignKey: "gameId", onDelete: "CASCADE" });
	GamePopularity.belongsTo(Game, { foreignKey: "gameId" });
}

function userGameTags() {
	User.hasMany(UserGameTag, { foreignKey: "userId", onDelete: "CASCADE" });
	UserGameTag.belongsTo(User, { foreignKey: "userId" });
	Game.hasMany(UserGameTag, { foreignKey: "gameId", onDelete: "CASCADE" });
	UserGameTag.belongsTo(Game, { foreignKey: "gameId" });
	User.hasMany(MoodTagMeta, { foreignKey: "userId", onDelete: "CASCADE" });
	MoodTagMeta.belongsTo(User, { foreignKey: "userId" });
}

function savedFilters() {
	User.hasMany(SavedFilter, { foreignKey: "userId", onDelete: "CASCADE" });
	SavedFilter.belongsTo(User, { foreignKey: "userId" });
}

function queue() {
	User.hasMany(Queue, { foreignKey: "userId", onDelete: "CASCADE" });
	Queue.belongsTo(User, { foreignKey: "userId" });

	Backlog.hasMany(Queue, { foreignKey: "backlogId", onDelete: "CASCADE" });
	Queue.belongsTo(Backlog, { foreignKey: "backlogId" });
}

function wishlist() {
	User.hasMany(Wishlist, { foreignKey: "userId", onDelete: "CASCADE" });
	Wishlist.belongsTo(User, { foreignKey: "userId" });

	Game.hasMany(Wishlist, { foreignKey: "gameId", onDelete: "CASCADE" });
	Wishlist.belongsTo(Game, { foreignKey: "gameId" });

	Platform.hasMany(Wishlist, { foreignKey: "platformId" });
	Wishlist.belongsTo(Platform, { foreignKey: "platformId" });
}

function favorites() {
	User.hasMany(Favorite, { foreignKey: "userId", onDelete: "CASCADE" });
	Favorite.belongsTo(User, { foreignKey: "userId" });

	Game.hasMany(Favorite, { foreignKey: "gameId", onDelete: "CASCADE" });
	Favorite.belongsTo(Game, { foreignKey: "gameId" });
}

function gamePlatinums() {
	User.hasMany(GamePlatinum, { foreignKey: "userId", onDelete: "CASCADE" });
	GamePlatinum.belongsTo(User, { foreignKey: "userId" });

	Game.hasMany(GamePlatinum, { foreignKey: "gameId", onDelete: "CASCADE" });
	GamePlatinum.belongsTo(Game, { foreignKey: "gameId" });

	Backlog.hasMany(GamePlatinum, {
		foreignKey: "backlogId",
		onDelete: "SET NULL"
	});
	GamePlatinum.belongsTo(Backlog, { foreignKey: "backlogId" });

	Platform.hasMany(GamePlatinum, { foreignKey: "platformId" });
	GamePlatinum.belongsTo(Platform, { foreignKey: "platformId" });
}

function gameExternalIds() {
	Game.hasMany(GameExternal, { foreignKey: "gameId", onDelete: "CASCADE" });
	GameExternal.belongsTo(Game, { foreignKey: "gameId" });
}

function externalDataAttempts() {
	Game.hasMany(ExternalDataAttempt, {
		foreignKey: "gameId",
		onDelete: "CASCADE"
	});
	ExternalDataAttempt.belongsTo(Game, { foreignKey: "gameId" });
}

function gameReports() {
	User.hasMany(GameReport, { foreignKey: "userId", onDelete: "CASCADE" });
	GameReport.belongsTo(User, { foreignKey: "userId" });

	Game.hasMany(GameReport, { foreignKey: "gameId", onDelete: "CASCADE" });
	GameReport.belongsTo(Game, { foreignKey: "gameId" });
}

function refreshTokens() {
	User.hasMany(RefreshToken, { foreignKey: "userId", onDelete: "CASCADE" });
	RefreshToken.belongsTo(User, { foreignKey: "userId" });
}

function passwordResetTokens() {
	User.hasMany(PasswordResetToken, {
		foreignKey: "userId",
		onDelete: "CASCADE"
	});
	PasswordResetToken.belongsTo(User, { foreignKey: "userId" });
}

function userInvitations() {
	User.hasMany(UserInvitation, {
		foreignKey: "invitedById",
		onDelete: "SET NULL"
	});
	UserInvitation.belongsTo(User, { foreignKey: "invitedById" });
}

function userFollowers() {
	User.hasMany(UserFollower, {
		foreignKey: "followerId",
		as: "Following",
		onDelete: "CASCADE"
	});
	User.hasMany(UserFollower, {
		foreignKey: "followingId",
		as: "Followers",
		onDelete: "CASCADE"
	});
	UserFollower.belongsTo(User, { foreignKey: "followerId", as: "Follower" });
	UserFollower.belongsTo(User, {
		foreignKey: "followingId",
		as: "Following"
	});
}

function userFollowRequests() {
	UserFollowRequest.belongsTo(User, {
		foreignKey: "requesterId",
		as: "Requester"
	});
	UserFollowRequest.belongsTo(User, {
		foreignKey: "targetId",
		as: "Target"
	});
}

function activities() {
	User.hasMany(Activity, { foreignKey: "userId", onDelete: "CASCADE" });
	Activity.belongsTo(User, { foreignKey: "userId" });

	Activity.hasOne(ActivityGame, {
		foreignKey: "activityId",
		onDelete: "CASCADE"
	});
	ActivityGame.belongsTo(Activity, { foreignKey: "activityId" });
	Game.hasMany(ActivityGame, { foreignKey: "gameId", onDelete: "CASCADE" });
	ActivityGame.belongsTo(Game, { foreignKey: "gameId" });

	Activity.hasOne(ActivityList, {
		foreignKey: "activityId",
		onDelete: "CASCADE"
	});
	ActivityList.belongsTo(Activity, { foreignKey: "activityId" });
	List.hasMany(ActivityList, { foreignKey: "listId", onDelete: "CASCADE" });
	ActivityList.belongsTo(List, { foreignKey: "listId" });

	Activity.hasOne(ActivityUser, {
		foreignKey: "activityId",
		onDelete: "CASCADE"
	});
	ActivityUser.belongsTo(Activity, { foreignKey: "activityId" });
	User.hasMany(ActivityUser, {
		foreignKey: "targetUserId",
		onDelete: "CASCADE"
	});
	ActivityUser.belongsTo(User, {
		foreignKey: "targetUserId",
		as: "TargetUser"
	});

	Activity.hasOne(ActivityTag, {
		foreignKey: "activityId",
		onDelete: "CASCADE"
	});
	ActivityTag.belongsTo(Activity, { foreignKey: "activityId" });
	ActivityTag.hasMany(ActivityTagGame, {
		foreignKey: "activityTagId",
		onDelete: "CASCADE"
	});
	ActivityTagGame.belongsTo(ActivityTag, { foreignKey: "activityTagId" });
	Game.hasMany(ActivityTagGame, {
		foreignKey: "gameId",
		onDelete: "CASCADE"
	});
	ActivityTagGame.belongsTo(Game, { foreignKey: "gameId" });
}

function scoreSources() {
	ScoreSource.hasMany(GameScore, {
		foreignKey: "source",
		sourceKey: "code",
		onUpdate: "CASCADE",
		onDelete: "RESTRICT"
	});
	GameScore.belongsTo(ScoreSource, {
		foreignKey: "source",
		targetKey: "code"
	});
	ScoreSource.hasMany(List, {
		foreignKey: "scoreSource",
		sourceKey: "code",
		onUpdate: "CASCADE",
		onDelete: "RESTRICT"
	});
	List.belongsTo(ScoreSource, {
		foreignKey: "scoreSource",
		targetKey: "code"
	});
}
