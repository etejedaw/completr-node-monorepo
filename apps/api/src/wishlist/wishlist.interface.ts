export interface WishlistUsage {
	used: number;
	limit: number | null;
}

export interface ImportedWishlistEntry {
	id: string;
	gameId: string;
}

export interface ImportWishlistEntriesInput {
	userId: string;
	platformId: string;
	limit: number | null;
	entries: ImportedWishlistEntry[];
}
