import { type BulkSkippedItem } from "../common/interfaces/bulk-result.interface";
import { type Game } from "../games/game.model";
import { type MoodTagMeta } from "./mood-tag-meta.model";

export interface TagIdentity {
	tag: string;
	code: string;
}

export interface ReplacedGameTags {
	tags: string[];
	added: TagIdentity[];
	removed: TagIdentity[];
}

export interface AddedTagGames extends TagIdentity {
	usageCount: number;
	added: string[];
	alreadyTagged: string[];
	skipped: BulkSkippedItem[];
}

export interface GameCommunityTagRow {
	code: string;
	players: number;
	myTags: string[];
}

export interface GameCommunityTag extends TagIdentity {
	players: number;
	myTags: string[];
	myVersion: string | null;
}

export interface CommunityTagStatsRow {
	code: string;
	games: number;
	players: number;
}

export interface CommunityTagStats extends CommunityTagStatsRow {
	tag: string;
}

export interface TaggedGameIdRow {
	gameId: string;
}

export interface PublicTaggedGameRow extends TaggedGameIdRow {
	players: number;
}

export interface UserTagRow extends TagIdentity {
	usageCount: number;
	description: string | null;
	favoriteOrder: number | null;
	icon: string | null;
	color: string | null;
}

export interface TagDetails {
	description?: string | null;
	icon?: string | null;
	color?: string | null;
}

export interface TotalRow {
	total: number;
}

export interface TaggedGame {
	game: Game;
	players: number;
}

export interface TaggedGamesSlice {
	total: number;
	games: Game[];
}

export interface TaggedGamePreviewRow extends TaggedGameIdRow, TotalRow {
	code: string;
}

export interface OwnTaggedGamesPage extends TagIdentity, TaggedGamesSlice {}

export interface FavoriteTaggedGamesPage extends TaggedGamesSlice {
	favorite: MoodTagMeta;
}

export interface TaggedGamesPage extends TagIdentity {
	total: number;
	games: TaggedGame[];
}
