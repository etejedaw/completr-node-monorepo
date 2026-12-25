import { releaseYearGap } from "./release-year-gap.util";

const MAX_RELEASE_YEAR_GAP = 1;

export function isReleaseYearMismatch(
	gameReleaseAt: Date | string | null | undefined,
	detailReleaseYear: number | null
) {
	return (
		releaseYearGap(gameReleaseAt, detailReleaseYear) > MAX_RELEASE_YEAR_GAP
	);
}
