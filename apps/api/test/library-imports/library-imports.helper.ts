import assert from "node:assert/strict";

import { type LibraryGameMatch } from "../../src/games/games-library-lookup.interface";
import { type LibraryImportRowResult } from "../../src/library-imports/library-imports.constants";
import { type LibraryImportProcessorDependencies } from "../../src/library-imports/library-imports.interface";
import { registerLibraryImportDependencies } from "../../src/library-imports/services/library-import-processor.service";
import { whenLibraryImportsIdle } from "../../src/library-imports/services/library-import-queue.service";
import { Platform } from "../../src/platforms/platform.model";
import { api } from "../helpers/app.helper";
import { createGame } from "../helpers/factories.helper";

export const IMPORTS_PATH = "/users/me/library-imports";

export interface ImportBody {
	id: string;
	type: string;
	status: string;
	isPublic: boolean;
	totalRows: number;
	processedRows: number;
	counts: Record<LibraryImportRowResult, number>;
	hasNewCatalogGames: boolean;
	completedAt: string | null;
}

export interface RowBody {
	id: string;
	position: number;
	title: string;
	steamId: string | null;
	result: LibraryImportRowResult;
	reason: string | null;
	game: { id: string; title: string } | null;
}

export function csvOf(rows: [title: string, id: string | number][]) {
	return [
		"game,id,hours,last_played",
		...rows.map(([title, id]) => `${title},${id},,`)
	].join("\n");
}

export function wishlistCsvOf(rows: [title: string, id: string | number][]) {
	return [
		"game,id,rank,added,price",
		...rows.map(
			([title, id], index) =>
				`${title},${id},${index + 1},2025-01-01,9.99`
		)
	].join("\n");
}

export function createSteamPlatform() {
	return Platform.create({
		name: "Steam",
		code: "steam",
		abbreviation: "STEAM",
		manufacturer: "Valve"
	});
}

export function fakeLookups(
	overrides: Partial<LibraryImportProcessorDependencies> = {}
) {
	const catalog = new Map<string, LibraryGameMatch>();
	const online = new Map<string, LibraryGameMatch>();
	const onlineCalls: { steamIds: string[]; allowRawg: boolean }[] = [];
	const populationRequests: number[] = [];

	registerLibraryImportDependencies({
		findGamesInCatalog: queries =>
			Promise.resolve(
				new Map(
					queries.map(({ steamId }) => [
						steamId,
						catalog.get(steamId) ?? { status: "not_found" }
					])
				)
			),
		findGamesOnline: (queries, { allowRawg }) => {
			onlineCalls.push({
				steamIds: queries.map(({ steamId }) => steamId),
				allowRawg
			});
			return Promise.resolve({
				matches: new Map(
					queries.map(({ steamId }) => [
						steamId,
						online.get(steamId) ?? { status: "not_found" }
					])
				),
				rawgLookups: allowRawg ? queries.length : 0
			});
		},
		requestExternalDataPopulation: () => {
			populationRequests.push(Date.now());
			return Promise.resolve();
		},
		...overrides
	});

	return {
		catalog,
		online,
		onlineCalls,
		populationRequests,
		async addCatalogGames(count: number, firstSteamId = 1000) {
			const games = [];
			for (let index = 0; index < count; index++) {
				const game = await createGame();
				const steamId = String(firstSteamId + index);
				catalog.set(steamId, {
					status: "found",
					gameId: game.id,
					created: false
				});
				games.push({ game, steamId });
			}
			return games;
		}
	};
}

export function upload(authorization: string, csv: string, query = {}) {
	return api()
		.post(IMPORTS_PATH)
		.query(query)
		.set("Authorization", authorization)
		.set("Content-Type", "text/csv")
		.send(csv);
}

export async function latestImport(authorization: string) {
	const response = await api()
		.get(`${IMPORTS_PATH}/latest`)
		.set("Authorization", authorization)
		.expect(200);
	return response.body.data as {
		import: ImportBody;
		shelf: { used: number; limit: number | null };
		wishlist: { used: number; limit: number | null };
	};
}

export async function importAndWait(
	authorization: string,
	csv: string,
	query = {}
) {
	const response = await upload(authorization, csv, query);
	assert.equal(response.status, 201, JSON.stringify(response.body));
	await whenLibraryImportsIdle();
	return (await latestImport(authorization)).import;
}

export async function importRows(
	authorization: string,
	importId: string,
	query: object = { limit: 100 }
) {
	const response = await api()
		.get(`${IMPORTS_PATH}/${importId}/rows`)
		.query(query)
		.set("Authorization", authorization)
		.expect(200);
	return response.body.data as { rows: RowBody[]; total: number };
}

export function postAction(
	authorization: string,
	path: string,
	body: object = {}
) {
	return api()
		.post(`${IMPORTS_PATH}/${path}`)
		.set("Authorization", authorization)
		.send(body);
}

export function resultsOf(rows: RowBody[]) {
	return rows.map(({ result }) => result);
}
