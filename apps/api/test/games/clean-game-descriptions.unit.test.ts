import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import { cleanGameDescriptions } from "../../scripts/clean-game-descriptions";
import { Game } from "../../src/games/game.model";

const ENGLISH =
	"A thief must pull off a series of dangerous heists to survive in the city.";
const MIXED = `${ENGLISH}\nEspañol\nUn ladrón tiene que dar una serie de golpes para sobrevivir en la ciudad.`;

function fakeCatalog(updatedRows: number) {
	const batches = [
		[
			{ id: "1", code: "mixed", description: MIXED },
			{ id: "2", code: "clean", description: ENGLISH },
			{ id: "3", code: "empty", description: "" }
		],
		[]
	];
	let call = 0;
	mock.method(Game, "findAll", async () => batches[call++] ?? []);
	return mock.method(Game, "update", async () => [updatedRows]);
}

void describe("cleanGameDescriptions", () => {
	afterEach(() => mock.restoreAll());

	void it("writes nothing without the apply flag", async () => {
		const update = fakeCatalog(1);

		const totals = await cleanGameDescriptions(false);

		assert.equal(update.mock.callCount(), 0);
		assert.deepEqual(totals, {
			scanned: 3,
			changed: 1,
			written: 0,
			skipped: 0
		});
	});

	void it("writes only while the description is unchanged", async () => {
		const update = fakeCatalog(1);

		const totals = await cleanGameDescriptions(true);

		assert.deepEqual(update.mock.calls[0]?.arguments, [
			{ description: ENGLISH },
			{ where: { id: "1", description: MIXED } }
		]);
		assert.equal(totals.written, 1);
	});

	void it("counts a description edited meanwhile as skipped", async () => {
		fakeCatalog(0);

		const totals = await cleanGameDescriptions(true);

		assert.equal(totals.written, 0);
		assert.equal(totals.skipped, 1);
	});
});
