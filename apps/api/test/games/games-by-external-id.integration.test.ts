import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EXTERNAL_SOURCES } from "../../src/game-external/game-external.model";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { createCatalogGame, linkExternal } from "./external-data-fakes.helper";

let authorization: string;

useTestDatabase(async () => {
	authorization = (await createUserWithSession()).authorization;
});

function getByExternalId(source: string, externalId: string) {
	return api()
		.get(`/games/external/${source}/${externalId}`)
		.set("Authorization", authorization);
}

void describe("GET /games/external/:source/:externalId", () => {
	void it("returns the game linked to the id in every source", async () => {
		const game = await createCatalogGame("Everywhere", {
			releaseAt: "2019-02-14"
		});
		for (const source of EXTERNAL_SOURCES)
			await linkExternal(game.id, source, "every-where");

		for (const source of EXTERNAL_SOURCES) {
			const response = await getByExternalId(source, "every-where");

			assert.equal(response.status, 200);
			assert.deepEqual(response.body, {
				data: {
					games: [
						{
							id: game.id,
							code: game.code,
							title: "Everywhere",
							variant: null,
							coverUrl: null,
							backgroundUrl: null,
							releaseAt: "2019-02-14"
						}
					]
				}
			});
		}
	});

	void it("returns only the active variants, ordered by title", async () => {
		const second = await createCatalogGame("Pack B", { variant: "B" });
		const first = await createCatalogGame("Pack A", { variant: "A" });
		const inactive = await createCatalogGame("Pack C", {
			variant: "C",
			isActive: false
		});
		for (const { id } of [second, first, inactive])
			await linkExternal(id, "steam", "500");

		const response = await getByExternalId("steam", "500");

		assert.deepEqual(
			response.body.data.games.map(
				(game: { variant: string }) => game.variant
			),
			["A", "B"]
		);
	});

	void it("answers 404 for an unknown id, another source or an inactive game", async () => {
		const active = await createCatalogGame("Only Steam");
		await linkExternal(active.id, "steam", "600");
		const inactive = await createCatalogGame("Gone", { isActive: false });
		await linkExternal(inactive.id, "steam", "601");

		for (const [source, id] of [
			["steam", "602"],
			["hltb", "600"],
			["steam", "601"]
		] as const) {
			const response = await getByExternalId(source, id);
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "GAME_NOT_FOUND");
		}
	});

	void it("rejects unknown sources and garbage ids", async () => {
		for (const [source, id] of [
			["epic", "1"],
			["steam", "%00"],
			["steam", "9".repeat(256)]
		] as const)
			assert.equal((await getByExternalId(source, id)).status, 422);
	});

	void it("rejects an invalid session", async () => {
		const response = await api()
			.get("/games/external/steam/600")
			.set("Authorization", "Bearer not-a-token");

		assert.equal(response.status, 401);
	});
});
