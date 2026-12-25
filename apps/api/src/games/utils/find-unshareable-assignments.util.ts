import { type ExternalIdAssignment } from "../games-external-data.interface";
import { indexByKeys } from "./index-by-keys.util";

export function findUnshareableAssignments(
	assignments: readonly ExternalIdAssignment[],
	currentOwners: readonly {
		gameId: string;
		source: string;
		externalId: string;
	}[],
	gameIdsWithVariant: ReadonlySet<string>
): Set<ExternalIdAssignment> {
	const claimsById = indexByKeys(
		[...assignments, ...currentOwners],
		claim => [externalIdKey(claim)]
	);

	return new Set(
		assignments.filter(assignment => {
			const claimantIds = new Set(
				claimsById
					.get(externalIdKey(assignment))
					?.map(claim => claim.gameId)
			);
			return (
				claimantIds.size > 1 &&
				[...claimantIds].some(gameId => !gameIdsWithVariant.has(gameId))
			);
		})
	);
}

function externalIdKey(claim: { source: string; externalId: string }) {
	return `${claim.source}:${claim.externalId}`;
}
