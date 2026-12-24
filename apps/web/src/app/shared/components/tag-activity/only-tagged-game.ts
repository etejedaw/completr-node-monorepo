import {
	type TagActivityGame,
	type TagActivityTarget
} from "./tag-activity.model";

export function onlyTaggedGame(
	target: TagActivityTarget
): TagActivityGame | null {
	return target.gamesCount === 1 ? (target.games[0] ?? null) : null;
}
