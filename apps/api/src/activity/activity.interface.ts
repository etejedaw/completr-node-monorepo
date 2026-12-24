export interface ActivityGameReference {
	id: string;
	title: string;
	code: string;
	coverUrl?: string | null;
	backgroundUrl?: string | null;
}

export interface ActivityTagReference {
	tag: string;
	code: string;
}

export interface GameTagChanges {
	added: readonly ActivityTagReference[];
	removed: readonly ActivityTagReference[];
}

export interface ActivityTaggedGames {
	gamesCount: number;
	games: ActivityGameReference[];
}

export interface ActivityTaggedGameRow extends ActivityGameReference {
	activityId: string;
	gamesCount: number;
}
