import { gameRatioSummarySerializer } from "../games/games.serializer";
import { type MoodTagMeta } from "./mood-tag-meta.model";
import {
	type CommunityTagStats,
	type GameCommunityTag,
	type OwnTaggedGamesPage,
	type TaggedGame,
	type TaggedGamesPage,
	type UserTagRow
} from "./mood-tags.interface";
import { toTagCode } from "./utils/to-tag-code.util";

export function userTagSerializer(row: UserTagRow) {
	return {
		tag: row.tag,
		code: toTagCode(row.tag),
		usageCount: row.usageCount,
		description: row.description,
		favoriteOrder: row.favoriteOrder,
		icon: row.icon,
		color: row.color
	};
}

export function gameCommunityTagSerializer(row: GameCommunityTag) {
	return {
		tag: row.tag,
		code: row.code,
		players: row.players,
		mine: row.myTags.length > 0,
		myTags: row.myTags,
		myVersion: row.myVersion
	};
}

export function communityTagSerializer(row: CommunityTagStats) {
	return {
		tag: row.tag,
		code: row.code,
		games: row.games,
		players: row.players
	};
}

function taggedGameSerializer(entry: TaggedGame) {
	return {
		...gameRatioSummarySerializer(entry.game.get({ plain: true })),
		players: entry.players
	};
}

export function taggedGamesPageSerializer(page: TaggedGamesPage) {
	return {
		tag: page.tag,
		code: page.code,
		total: page.total,
		games: page.games.map(taggedGameSerializer)
	};
}

export function ownTaggedGamesPageSerializer(page: OwnTaggedGamesPage) {
	return {
		tag: page.tag,
		code: page.code,
		total: page.total,
		games: page.games.map(game =>
			gameRatioSummarySerializer(game.get({ plain: true }))
		)
	};
}

export function favoriteTagSerializer(meta: MoodTagMeta) {
	return {
		tag: meta.tag,
		code: toTagCode(meta.tag),
		icon: meta.icon,
		color: meta.color
	};
}
