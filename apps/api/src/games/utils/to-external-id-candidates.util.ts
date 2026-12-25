import {
	EXTERNAL_ID_PATTERNS,
	type ExternalIdLookupSource
} from "../games.constants";
import {
	type CatalogedExternalGame,
	type ExternalIdCandidate
} from "../games-external-data.interface";

export function toExternalIdCandidates(
	externalGames: readonly CatalogedExternalGame[],
	source: ExternalIdLookupSource
): ExternalIdCandidate[] {
	return externalGames.flatMap(externalGame => {
		const validIds = externalGame.externalIds[source].filter(externalId =>
			EXTERNAL_ID_PATTERNS[source].test(externalId)
		);
		return orNull(validIds).flatMap(externalId =>
			orNull(externalGame.rawgSlugs).flatMap(rawgSlug =>
				orNull(externalGame.labels).map(label => ({
					externalId,
					label,
					rawgSlug,
					releaseYear: externalGame.releaseYear
				}))
			)
		);
	});
}

function orNull(values: readonly string[]): readonly (string | null)[] {
	return values.length > 0 ? values : [null];
}
