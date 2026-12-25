export const MIN_GAMES_FOR_COMPLETION_MEDAL = 4;

export function earnsCompletionMedal(
	completed: number,
	total: number
): boolean {
	return total >= MIN_GAMES_FOR_COMPLETION_MEDAL && completed >= total;
}
