import {
	type ExternalDataGame,
	type HltbIdCandidate
} from "../games-external-data.interface";
import { type HltbIdResolution } from "../games-external-data.types";
import { resolveExternalId } from "./resolve-external-id.util";

export function resolveHltbId(
	game: Pick<ExternalDataGame, "title" | "code" | "releaseAt">,
	candidates: readonly HltbIdCandidate[]
): HltbIdResolution {
	const resolution = resolveExternalId(
		game,
		candidates.map(({ hltbId, ...candidate }) => ({
			...candidate,
			externalId: hltbId
		}))
	);
	if (resolution.status !== "resolved") return resolution;
	return {
		status: "resolved",
		hltbId: resolution.externalId,
		matchedBy: resolution.matchedBy
	};
}
