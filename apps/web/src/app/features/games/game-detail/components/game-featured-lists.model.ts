export interface FeaturedList {
	id: string;
	name: string;
	description?: string;
	isOfficial: boolean;
	progress?: { completed: number; total: number } | null;
	owner: { username: string } | null;
}
