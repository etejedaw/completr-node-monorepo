import * as moodTagsService from "../../mood-tags/mood-tags.service";
import { type RewindRun } from "../rewind-run.interface";
import { listClosedGameIds } from "../utils/list-closed-game-ids.util";

export function findClosedGameTags(
	ownerId: string,
	runs: RewindRun[],
	year: number
): Promise<Map<string, string[]>> {
	return moodTagsService.findTagsForGames(
		ownerId,
		listClosedGameIds(runs, year)
	);
}
