export function releaseYearGap(
	gameReleaseAt: Date | string | null | undefined,
	detailReleaseYear: number | null
) {
	if (!gameReleaseAt || detailReleaseYear === null) return 0;
	const gameYear = new Date(gameReleaseAt).getUTCFullYear();
	if (!Number.isFinite(gameYear)) return 0;
	return Math.abs(gameYear - detailReleaseYear);
}
