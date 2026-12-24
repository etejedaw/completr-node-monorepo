import { type Appendable } from "../../core/utils/http-params";
import { type TagActivityTarget } from "../../shared/components/tag-activity/tag-activity.model";

export interface ActivityTarget {
	type: "game" | "list" | "user";
	id: string;
	name: string;
	code?: string;
	username?: string;
	coverUrl?: string;
	backgroundUrl?: string;
	avatarUrl?: string;
	role?: string;
	hasPremium?: boolean;
}

export interface FeedActivity {
	id: string;
	type: string;
	createdAt: string;
	user: {
		id: string;
		username: string;
		name: string;
		avatarUrl: string | null;
		role?: string;
		hasPremium?: boolean;
	} | null;
	target: ActivityTarget | TagActivityTarget | null;
	game: ActivityTarget | null;
}

export type FeedCategory = "games" | "lists" | "social";

export interface FeedPagination extends Record<string, Appendable> {
	limit?: number;
	offset?: number;
	category?: FeedCategory;
	types?: string;
}
