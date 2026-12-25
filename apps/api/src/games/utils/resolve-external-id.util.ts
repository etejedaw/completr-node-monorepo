import {
	type ExternalDataGame,
	type ExternalIdCandidate
} from "../games-external-data.interface";
import { type ExternalIdResolution } from "../games-external-data.types";
import { isReleaseYearMismatch } from "./is-release-year-mismatch.util";
import { normalizeGameTitle } from "./normalize-game-title.util";
import { releaseYearGap } from "./release-year-gap.util";

const MAX_SAME_TITLE_RELEASE_YEAR_GAP = 7;

export function resolveExternalId(
	game: Pick<ExternalDataGame, "title" | "code" | "releaseAt">,
	candidates: readonly ExternalIdCandidate[]
): ExternalIdResolution {
	const rawgSlug = game.code?.trim();
	const title = normalizeGameTitle(game.title);
	const hasSameTitle = ({ label }: ExternalIdCandidate) =>
		label !== null && normalizeGameTitle(label) === title;
	const hasCompatibleYear = ({ releaseYear }: ExternalIdCandidate) =>
		!isReleaseYearMismatch(game.releaseAt, releaseYear);
	const isSameTitleRerelease = (candidate: ExternalIdCandidate) =>
		hasSameTitle(candidate) &&
		releaseYearGap(game.releaseAt, candidate.releaseYear) <=
			MAX_SAME_TITLE_RELEASE_YEAR_GAP;

	const slugCandidates = candidates.filter(
		candidate =>
			rawgSlug &&
			candidate.rawgSlug === rawgSlug &&
			candidate.externalId !== null
	);
	const [onlySlugId, ...otherSlugIds] = distinctIds(
		slugCandidates.filter(
			candidate =>
				hasCompatibleYear(candidate) || isSameTitleRerelease(candidate)
		)
	);
	if (onlySlugId && otherSlugIds.length === 0)
		return {
			status: "resolved",
			externalId: onlySlugId,
			matchedBy: "rawg_slug"
		};

	const labelIds = distinctIds(
		candidates.filter(
			candidate => hasSameTitle(candidate) && hasCompatibleYear(candidate)
		)
	);
	const [onlyLabelId] = labelIds;
	if (labelIds.length === 1 && onlyLabelId)
		return {
			status: "resolved",
			externalId: onlyLabelId,
			matchedBy: "label"
		};
	if (labelIds.length > 1 || slugCandidates.length > 0)
		return { status: "ambiguous" };
	return { status: "not_found" };
}

function distinctIds(candidates: readonly ExternalIdCandidate[]) {
	return [...new Set(candidates.map(candidate => candidate.externalId))];
}
