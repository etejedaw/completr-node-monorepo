import {
	REWIND_TOP_TAGS_LIMIT,
	REWIND_TOP_TAGS_MIN_GAMES
} from "../rewind.constants";
import { type RewindTag } from "../rewind.interface";
import { type RewindRun } from "../rewind-run.interface";
import { compareText } from "./compare-text.util";
import { listClosedGameIds } from "./list-closed-game-ids.util";

function compareByGameCount(first: RewindTag, second: RewindTag) {
	return second.count - first.count || compareText(first.name, second.name);
}

export function pickTopTags(
	runs: RewindRun[],
	year: number,
	tagsByGame: ReadonlyMap<string, readonly string[]>
): RewindTag[] {
	const gamesByTag = new Map<string, number>();
	for (const gameId of listClosedGameIds(runs, year))
		for (const tag of tagsByGame.get(gameId) ?? [])
			gamesByTag.set(tag, (gamesByTag.get(tag) ?? 0) + 1);

	return [...gamesByTag]
		.map(([name, count]) => ({ name, count }))
		.filter(tag => tag.count >= REWIND_TOP_TAGS_MIN_GAMES)
		.sort(compareByGameCount)
		.slice(0, REWIND_TOP_TAGS_LIMIT);
}
