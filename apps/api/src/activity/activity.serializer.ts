import { type User } from "../users/user.model";
import { type ActivityGameReference } from "./activity.interface";
import { type Activity } from "./activity.model";
import { type TaggedGamesByActivity } from "./activity.types";

export function activitySerializer(
	activity: Activity,
	premiumUserIds?: ReadonlySet<string>,
	taggedGames?: TaggedGamesByActivity
) {
	const target = resolveTarget(activity, premiumUserIds, taggedGames);

	return {
		id: activity.id,
		type: activity.type,
		createdAt: activity.createdAt,
		user: userSerializer(activity.User, premiumUserIds),
		target,
		game: resolveMetadataGame(activity)
	};
}

function resolveMetadataGame(activity: Activity) {
	const game = activity.metadata?.game as ActivityGameReference | undefined;
	return game ? serializeGameTarget(game) : undefined;
}

function serializeGameTarget(game: ActivityGameReference) {
	return {
		type: "game",
		id: game.id,
		name: game.title,
		code: game.code,
		coverUrl: game.coverUrl ?? null,
		backgroundUrl: game.backgroundUrl
	};
}

function resolveTarget(
	activity: Activity,
	premiumUserIds?: ReadonlySet<string>,
	taggedGames?: TaggedGamesByActivity
) {
	if (activity.ActivityGame?.Game) {
		return serializeGameTarget(activity.ActivityGame.Game);
	}

	if (activity.ActivityList?.List) {
		const list = activity.ActivityList.List;
		return {
			type: "list",
			id: list.id,
			name: list.name
		};
	}

	if (activity.ActivityUser?.TargetUser) {
		const targetUser = activity.ActivityUser.TargetUser;
		return {
			type: "user",
			id: targetUser.id,
			name: targetUser.name || targetUser.username,
			username: targetUser.username,
			avatarUrl: targetUser.avatarUrl,
			role: targetUser.role,
			hasPremium: premiumUserIds?.has(targetUser.id) ?? false
		};
	}

	if (activity.ActivityTag) {
		const { tag, code } = activity.ActivityTag;
		const { gamesCount, games } = taggedGames?.get(activity.id) ?? {
			gamesCount: 0,
			games: []
		};
		return {
			type: "tag",
			name: tag,
			code,
			gamesCount,
			games: games.map(serializeGameTarget)
		};
	}

	return null;
}

function userSerializer(user?: User, premiumUserIds?: ReadonlySet<string>) {
	if (!user) return null;
	return {
		id: user.id,
		username: user.username,
		name: user.name,
		avatarUrl: user.avatarUrl,
		role: user.role,
		hasPremium: premiumUserIds?.has(user.id) ?? false
	};
}
