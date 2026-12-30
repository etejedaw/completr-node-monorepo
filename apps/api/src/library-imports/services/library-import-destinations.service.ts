import * as gameShelfServiceError from "../../game-shelf/errors/game-shelf.service-error";
import * as gameShelfService from "../../game-shelf/game-shelf.service";
import * as wishlistServiceError from "../../wishlist/errors/wishlist.service-error";
import * as wishlistService from "../../wishlist/wishlist.service";
import { type LibraryImportType } from "../library-imports.constants";
import { type LibraryImportDestination } from "../library-imports.interface";
import { type ImportedGameOutcome } from "../library-imports.types";

const shelfDestination: LibraryImportDestination = {
	withLock: gameShelfService.withLockedShelf,
	resolveLimit: gameShelfService.resolveShelfLimit,
	countEntries: gameShelfService.countShelfEntries,
	limitReachedError: gameShelfServiceError.limitReachedError,
	async addGames({ games, ...input }, transaction) {
		const outcomes = await gameShelfService.importShelfCopies(
			{
				...input,
				copies: games.map(({ rowId, gameId, addedAt }) => ({
					key: rowId,
					gameId,
					addedAt
				}))
			},
			transaction
		);
		return new Map(
			[...outcomes].map(
				([rowId, outcome]): [string, ImportedGameOutcome] => [
					rowId,
					{
						status: outcome.status,
						gameShelfId:
							outcome.status === "added" ? outcome.entryId : null
					}
				]
			)
		);
	},
	removeAddedGames(userId, rows, transaction) {
		return gameShelfService.removeUneditedShelfEntries(
			userId,
			rows.flatMap(({ gameShelfId }) => gameShelfId ?? []),
			transaction
		);
	}
};

const wishlistDestination: LibraryImportDestination = {
	withLock: wishlistService.withLockedWishlist,
	resolveLimit: wishlistService.resolveWishlistLimit,
	countEntries: wishlistService.countWishlistEntries,
	limitReachedError: wishlistServiceError.limitReachedError,
	async addGames({ userId, platformId, limit, games }, transaction) {
		const statuses = await wishlistService.importWishlistEntries(
			{
				userId,
				platformId,
				limit,
				entries: games.map(({ rowId, gameId }) => ({
					id: rowId,
					gameId
				}))
			},
			transaction
		);
		return new Map(
			[...statuses].map(
				([rowId, status]): [string, ImportedGameOutcome] => [
					rowId,
					{ status, gameShelfId: null }
				]
			)
		);
	},
	async removeAddedGames(userId, rows, transaction) {
		const removed = await wishlistService.removeWishlistEntries(
			userId,
			rows.map(({ id }) => id),
			transaction
		);
		return { removed, kept: 0 };
	}
};

const DESTINATIONS: Record<LibraryImportType, LibraryImportDestination> = {
	library: shelfDestination,
	wishlist: wishlistDestination
};

export function importDestinationOf(type: LibraryImportType) {
	return DESTINATIONS[type];
}
