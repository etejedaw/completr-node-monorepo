export interface TagActivityGame {
	id: string;
	name: string;
	code: string;
	coverUrl: string | null;
	backgroundUrl: string | null;
}

export interface TagActivityTarget {
	type: "tag";
	name: string;
	code: string;
	gamesCount: number;
	games: TagActivityGame[];
}
