import {
	type AddTagGamesResult,
	type TagGameSkipReason
} from "../../core/services/mood-tags.model";
import { MAX_TAGS_PER_GAME } from "../../shared/constants/mood-tags";
import { type AddedGamesNotice } from "./added-games-notice.model";

function gamesLabel(count: number) {
	return `${count} ${count === 1 ? "game" : "games"}`;
}

export function addedGamesNotice(result: AddTagGamesResult): AddedGamesNotice {
	const skippedFor = (reason: TagGameSkipReason) =>
		result.skipped.filter(item => item.code === reason).length;
	const full = skippedFor("MOOD_TAGS_TOO_MANY");
	const outsideLibrary = skippedFor("MOOD_TAGS_GAME_NOT_IN_LIBRARY");
	const repeated = result.alreadyTagged.length;

	const sentences = [
		result.added.length > 0
			? `Added ${gamesLabel(result.added.length)} to “${result.tag}”.`
			: `No games were added to “${result.tag}”.`
	];
	if (repeated > 0) sentences.push(`${repeated} already had it.`);
	if (full > 0)
		sentences.push(
			`${full} skipped: ${full === 1 ? "it already has" : "they already have"} ${MAX_TAGS_PER_GAME} tags.`
		);
	if (outsideLibrary > 0)
		sentences.push(`${outsideLibrary} skipped: no longer in your library.`);

	const addedTone = result.added.length > 0 ? "success" : "info";
	return {
		tone: result.skipped.length > 0 ? "warning" : addedTone,
		message: sentences.join(" ")
	};
}
