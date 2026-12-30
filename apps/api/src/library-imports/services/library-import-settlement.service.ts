import { type Transaction } from "sequelize";

import { sequelize } from "../../database/sequelize.database";
import * as gamesService from "../../games/games.service";
import { type LibraryGameMatch } from "../../games/games-library-lookup.interface";
import { LibraryImport } from "../library-import.model";
import { MAX_ROW_CANDIDATES } from "../library-imports.constants";
import {
	type LibraryImportSettlementInput,
	type LibraryRowMatch,
	type LibraryRowSettlement
} from "../library-imports.interface";
import { type ImportedGameOutcome } from "../library-imports.types";
import { importDestinationOf } from "./library-import-destinations.service";

function unmatchedSettlement(
	id: string,
	settlement: Pick<LibraryRowSettlement, "result"> &
		Partial<LibraryRowSettlement>
): LibraryRowSettlement {
	return {
		id,
		reason: null,
		candidateGameIds: [],
		gameId: null,
		gameShelfId: null,
		...settlement
	};
}

function settleUnmatchedRow(
	id: string,
	match: Exclude<LibraryGameMatch, { status: "found" }> | null
): LibraryRowSettlement {
	if (match === null)
		return unmatchedSettlement(id, { result: "limit_reached" });
	if (match.status === "ambiguous")
		return unmatchedSettlement(id, {
			result: "ambiguous",
			candidateGameIds: match.candidateIds.slice(0, MAX_ROW_CANDIDATES)
		});
	if (match.status === "possible_compilation")
		return unmatchedSettlement(id, {
			result: "not_found",
			reason: "possible_compilation"
		});
	if (match.status === "unavailable")
		return unmatchedSettlement(id, { result: "source_unavailable" });
	return unmatchedSettlement(id, { result: "not_found" });
}

function settleRow(
	{ row, match }: LibraryRowMatch,
	outcomes: ReadonlyMap<string, ImportedGameOutcome>
): LibraryRowSettlement {
	if (match?.status !== "found") return settleUnmatchedRow(row.id, match);
	const outcome = outcomes.get(row.id);
	if (!outcome) return unmatchedSettlement(row.id, { result: "not_found" });
	return unmatchedSettlement(row.id, {
		result: outcome.status,
		gameId: match.gameId,
		gameShelfId: outcome.gameShelfId
	});
}

async function storeSettlements(
	settlements: LibraryRowSettlement[],
	transaction: Transaction
) {
	await sequelize.query(
		`UPDATE "LibraryImportRows" AS "row"
		SET result = settled.result::"enum_LibraryImportRows_result",
			reason = settled.reason,
			"candidateGameIds" = settled."candidateGameIds",
			"gameId" = settled."gameId",
			"gameShelfId" = settled."gameShelfId",
			"updatedAt" = NOW()
		FROM jsonb_to_recordset($settlements::jsonb) AS settled(
			id uuid,
			result text,
			reason text,
			"candidateGameIds" uuid[],
			"gameId" uuid,
			"gameShelfId" uuid
		)
		WHERE "row".id = settled.id`,
		{ bind: { settlements: JSON.stringify(settlements) }, transaction }
	);
}

async function findGamesToAdd(
	queuedAt: Date,
	matches: LibraryRowMatch[],
	transaction: Transaction
) {
	const foundRows = matches.flatMap(({ row, match }) =>
		match?.status === "found" ? [{ row, gameId: match.gameId }] : []
	);
	const existingGameIds = new Set(
		await gamesService.findExistingGameIds(
			foundRows.map(({ gameId }) => gameId),
			transaction
		)
	);
	return foundRows
		.filter(({ gameId }) => existingGameIds.has(gameId))
		.map(({ row, gameId }) => ({
			rowId: row.id,
			gameId,
			addedAt: new Date(queuedAt.getTime() + row.position)
		}));
}

export async function settleImportBatch({
	libraryImport,
	platformId,
	limit,
	matches
}: LibraryImportSettlementInput): Promise<void> {
	const { id, userId, type, isPublic, queuedAt } = libraryImport;
	const destination = importDestinationOf(type);
	await destination.withLock(userId, async transaction => {
		const isStillRunning = await LibraryImport.count({
			where: { id, status: "running" },
			transaction
		});
		if (!isStillRunning) return;

		const outcomes = await destination.addGames(
			{
				userId,
				platformId,
				isPublic,
				limit,
				games: await findGamesToAdd(queuedAt, matches, transaction)
			},
			transaction
		);
		await storeSettlements(
			matches.map(match => settleRow(match, outcomes)),
			transaction
		);
	});
}
