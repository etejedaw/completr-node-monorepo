export interface TagAppearance {
	icon: string | null;
	color: string | null;
}

export interface UserTag extends TagAppearance {
	tag: string;
	code: string;
	usageCount: number;
	description: string | null;
	favoriteOrder: number | null;
}

export interface MyTagsResponse {
	data: { tags: UserTag[] };
}

export interface UpdateTagResponse {
	data: { tag: string; code: string };
}

export interface UpdateTagDto {
	newTag?: string;
	description?: string | null;
	icon?: string | null;
	color?: string | null;
}

export interface CreateTagDto {
	tag: string;
	description?: string | null;
	icon?: string | null;
	color?: string | null;
}

export interface CreatedTag extends TagAppearance {
	tag: string;
	code: string;
	description: string | null;
}

export interface CreateTagResponse {
	data: CreatedTag;
}

export type TagGameSkipReason =
	"MOOD_TAGS_TOO_MANY" | "MOOD_TAGS_GAME_NOT_IN_LIBRARY";

export interface AddTagGamesResult {
	tag: string;
	code: string;
	usageCount: number;
	added: string[];
	alreadyTagged: string[];
	skipped: { id: string; code: TagGameSkipReason }[];
}

export interface AddTagGamesResponse {
	data: AddTagGamesResult;
}

export interface GameTagsResponse {
	data: { tags: string[] };
}

export interface CommunityTag {
	tag: string;
	code: string;
	players: number;
	mine: boolean;
	myTags: string[];
	myVersion: string | null;
}

export interface CommunityTagsResponse {
	data: { tags: CommunityTag[] };
}

export interface PopularTag {
	tag: string;
	code: string;
	games: number;
	players: number;
}

export interface PopularTagsResponse {
	data: { tags: PopularTag[] };
}

export interface OwnTagGame {
	id: string;
	code: string;
	title: string;
	coverUrl?: string;
	backgroundUrl?: string;
	ratio: number | null;
}

export interface OwnTagGamesPage {
	tag: string;
	code: string;
	total: number;
	games: OwnTagGame[];
}

export interface OwnTagGamesResponse {
	data: OwnTagGamesPage;
}

export interface TagGame extends OwnTagGame {
	players: number;
}

export interface TagGamesPage {
	tag: string;
	code: string;
	total: number;
	games: TagGame[];
}

export interface TagGamesResponse {
	data: TagGamesPage;
}

export interface TagGamesQuery {
	limit: number;
	offset: number;
}

export interface FavoriteTagsResponse {
	data: { tags: string[] };
}
