import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pickTopTags } from "../../src/rewind/utils/pick-top-tags.util";
import { buildRun, finishedRun } from "./rewind-run.builder";

function tagsOf(entries: Record<string, string[]>) {
	return new Map(
		Object.entries(entries).map(([code, tags]) => [`id-${code}`, tags])
	);
}

function abandonedRun(gameCode: string, finishedAt: string) {
	return buildRun(gameCode, { status: "abandoned", finishedAt });
}

void describe("pickTopTags", () => {
	void it("counts finished and abandoned games of the year and drops tags on a single game", () => {
		const topTags = pickTopTags(
			[
				finishedRun("hades", "2026-03-10"),
				abandonedRun("tunic", "2026-05-10")
			],
			2026,
			tagsOf({ hades: ["cozy", "alone"], tunic: ["cozy"] })
		);

		assert.deepEqual(topTags, [{ name: "cozy", count: 2 }]);
	});

	void it("counts a game once however many times it was closed", () => {
		const runs = [
			finishedRun("hades", "2026-03-10"),
			finishedRun("hades", "2026-06-10"),
			abandonedRun("hades", "2026-08-10")
		];

		assert.deepEqual(
			pickTopTags(runs, 2026, tagsOf({ hades: ["cozy"] })),
			[]
		);
	});

	void it("ignores games closed in other years or never closed", () => {
		const runs = [
			finishedRun("hades", "2026-01-01"),
			finishedRun("celeste", "2025-12-31"),
			finishedRun("inside", "2027-01-01"),
			buildRun("tunic", { status: "playing", startedAt: "2026-02-02" })
		];

		assert.deepEqual(
			pickTopTags(
				runs,
				2026,
				tagsOf({
					hades: ["cozy"],
					celeste: ["cozy"],
					inside: ["cozy"],
					tunic: ["cozy"]
				})
			),
			[]
		);
	});

	void it("sorts by games, breaks ties by name and keeps five", () => {
		const topTags = pickTopTags(
			[
				finishedRun("a", "2026-01-01"),
				finishedRun("b", "2026-01-02"),
				finishedRun("c", "2026-01-03")
			],
			2026,
			tagsOf({
				a: ["zen", "fast", "epic", "dark", "coop", "art"],
				b: ["art", "coop", "dark", "epic", "fast", "zen"],
				c: ["zen"]
			})
		);

		assert.deepEqual(topTags, [
			{ name: "zen", count: 3 },
			{ name: "art", count: 2 },
			{ name: "coop", count: 2 },
			{ name: "dark", count: 2 },
			{ name: "epic", count: 2 }
		]);
	});

	void it("keeps the owner's exact name and is empty without tags or runs", () => {
		const name = "🎮 ".repeat(12) + "fin";
		const runs = [
			finishedRun("a", "2026-01-01"),
			finishedRun("b", "2026-01-02")
		];

		assert.deepEqual(
			pickTopTags(runs, 2026, tagsOf({ a: [name], b: [name] })),
			[{ name, count: 2 }]
		);
		assert.deepEqual(pickTopTags(runs, 2026, new Map()), []);
		assert.deepEqual(pickTopTags([], 2026, tagsOf({ a: [name] })), []);
	});
});
