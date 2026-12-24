import { type LibraryHeroPoster } from "../../shared/components/library-hero/library-hero.model";
import { gameArtUrl } from "../../shared/utils/game-art";
import { type FeedActivity } from "./feed.model";
import { type HeroGame } from "./feed-hero-posters.model";

export function gamePosters(activities: FeedActivity[]): LibraryHeroPoster[] {
	const seenGameKeys = new Set<string>();
	const posters: LibraryHeroPoster[] = [];
	for (const game of activities.flatMap(activityGames)) {
		const src = gameArtUrl(game, "portrait");
		if (!src) continue;
		const gameKey = gameIdentity(game);
		if (seenGameKeys.has(gameKey)) continue;
		seenGameKeys.add(gameKey);
		posters.push({ src, title: game.name });
	}
	return posters;
}

function activityGames({ game, target }: FeedActivity): HeroGame[] {
	if (game) return [game];
	if (target?.type === "game") return [target];
	return target?.type === "tag" ? target.games : [];
}

function gameIdentity(game: HeroGame): string {
	return game.id || game.code || game.name;
}
