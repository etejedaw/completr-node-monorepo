import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	type CatalogedExternalGame,
	type ExternalIdCandidate
} from "../../../src/games/games-external-data.interface";
import { findUnshareableAssignments } from "../../../src/games/utils/find-unshareable-assignments.util";
import { resolveExternalId } from "../../../src/games/utils/resolve-external-id.util";
import { resolveHltbId } from "../../../src/games/utils/resolve-hltb-id.util";
import { splitIntoBatches } from "../../../src/games/utils/split-into-batches.util";
import { toExternalIdCandidates } from "../../../src/games/utils/to-external-id-candidates.util";

const PREY = { title: "Prey", code: "prey", releaseAt: "2017-05-05" };

function candidate(
	overrides: Partial<ExternalIdCandidate>
): ExternalIdCandidate {
	return {
		externalId: null,
		label: null,
		releaseYear: null,
		rawgSlug: null,
		...overrides
	};
}

function externalGame(
	externalIds: Partial<CatalogedExternalGame["externalIds"]>
): CatalogedExternalGame {
	return {
		itemId: "Q1",
		labels: ["Hades"],
		releaseYear: 2020,
		rawgSlugs: [],
		externalIds: {
			hltb: [],
			opencritic: [],
			steam: [],
			metacritic: [],
			...externalIds
		}
	};
}

void describe("resolveExternalId", () => {
	void it("trusts the only id of the slug when the year agrees or is unknown, whatever the title", () => {
		for (const releaseYear of [2016, 2017, 2018, null])
			assert.deepEqual(
				resolveExternalId(PREY, [
					candidate({
						externalId: "1",
						rawgSlug: "prey",
						label: "Prey: Digital Deluxe",
						releaseYear
					}),
					candidate({ externalId: "2", label: "Prey" })
				]),
				{ status: "resolved", externalId: "1", matchedBy: "rawg_slug" }
			);
	});

	void it("accepts a slug with another year only when the title is the same", () => {
		const kentucky = {
			title: "Kentucky Route Zero",
			code: "kentucky-route-zero",
			releaseAt: "2020-01-28"
		};
		assert.deepEqual(
			resolveExternalId(kentucky, [
				candidate({
					externalId: "231200",
					rawgSlug: "kentucky-route-zero",
					label: "KENTUCKY ROUTE ZERO",
					releaseYear: 2013
				})
			]),
			{
				status: "resolved",
				externalId: "231200",
				matchedBy: "rawg_slug"
			}
		);
	});

	void it("accepts the same title up to seven years apart in either direction and no further", () => {
		const resolutionFor = (
			releaseYear: number | null,
			releaseAt: string | null = "2010-06-01"
		) =>
			resolveExternalId({ title: "Remake", code: "remake", releaseAt }, [
				candidate({
					externalId: "1",
					rawgSlug: "remake",
					label: "Remake",
					releaseYear
				})
			]).status;

		for (const year of [2003, 2008, 2012, 2017, null])
			assert.equal(resolutionFor(year), "resolved", String(year));
		for (const year of [1985, 2002, 2018, 2031])
			assert.equal(resolutionFor(year), "ambiguous", String(year));
		assert.equal(resolutionFor(1985, null), "resolved");
		assert.equal(resolutionFor(1985, "not a date"), "resolved");
	});

	void it("does not link the 1996 Tomb Raider to the 2013 one", () => {
		assert.deepEqual(
			resolveExternalId(
				{
					title: "Tomb Raider",
					code: "tomb-raider",
					releaseAt: "1996-10-25"
				},
				[
					candidate({
						externalId: "203160",
						rawgSlug: "tomb-raider",
						label: "Tomb Raider",
						releaseYear: 2013
					})
				]
			),
			{ status: "ambiguous" }
		);
	});

	void it("is ambiguous when the slug points to another title and year, or to an unnamed item of another year", () => {
		const sequel = {
			title: "Jurassic World Evolution 2",
			code: "jurassic-world-evolution-2",
			releaseAt: "2021-11-09"
		};
		for (const label of ["Jurassic World Evolution", null])
			assert.deepEqual(
				resolveExternalId(sequel, [
					candidate({
						externalId: "648350",
						rawgSlug: "jurassic-world-evolution-2",
						label,
						releaseYear: 2018
					})
				]),
				{ status: "ambiguous" }
			);
	});

	void it("is ambiguous when the slug has two ids and no title settles it", () => {
		const candidates = ["1", "2"].map(externalId =>
			candidate({ externalId, rawgSlug: "prey", label: "Other" })
		);
		assert.deepEqual(resolveExternalId(PREY, candidates), {
			status: "ambiguous"
		});
	});

	void it("does not borrow an id from a homonym when another homonym lacks it", () => {
		assert.deepEqual(
			resolveExternalId(PREY, [
				candidate({ externalId: "1", label: "Prey" }),
				candidate({ externalId: null, label: "PREY!" })
			]),
			{ status: "ambiguous" }
		);
	});

	void it("discards titles with a contradictory year and accepts an unknown one", () => {
		assert.deepEqual(
			resolveExternalId(PREY, [
				candidate({ externalId: "1", label: "Prey", releaseYear: 2006 })
			]),
			{ status: "not_found" }
		);
		assert.deepEqual(
			resolveExternalId(PREY, [
				candidate({ externalId: "1", label: "Prey" })
			]),
			{ status: "resolved", externalId: "1", matchedBy: "label" }
		);
	});

	void it("is not found without ids", () => {
		assert.deepEqual(resolveExternalId(PREY, []), { status: "not_found" });
		assert.deepEqual(
			resolveExternalId(PREY, [
				candidate({ label: "Prey", rawgSlug: "prey" })
			]),
			{ status: "not_found" }
		);
	});

	void it("backs the HLTB resolution with the same rules", () => {
		const base = { label: "Prey", releaseYear: 2017, rawgSlug: null };
		assert.deepEqual(resolveHltbId(PREY, [{ ...base, hltbId: "9" }]), {
			status: "resolved",
			hltbId: "9",
			matchedBy: "label"
		});
		assert.deepEqual(
			resolveHltbId(PREY, [
				{ ...base, hltbId: "9" },
				{ ...base, hltbId: "8" }
			]),
			{ status: "ambiguous" }
		);
	});
});

void describe("toExternalIdCandidates", () => {
	const cases = [
		["hltb", ["0", "012", "12a", "-1", "", "42"], ["42"]],
		["opencritic", ["game/463", "463"], ["463"]],
		["steam", ["app/10", "1.5", "10"], ["10"]],
		[
			"metacritic",
			["game/hades", "Hades", "tv/hades", "-hades", "hades-ii"],
			["hades-ii"]
		]
	] as const;

	for (const [source, ids, valid] of cases) {
		void it(`keeps only well-formed ${source} ids`, () => {
			assert.deepEqual(
				toExternalIdCandidates(
					[externalGame({ [source]: [...ids] })],
					source
				).map(({ externalId }) => externalId),
				valid
			);
		});
	}

	void it("keeps an item without valid ids as a candidate without id", () => {
		assert.deepEqual(
			toExternalIdCandidates([externalGame({ hltb: ["abc"] })], "hltb"),
			[
				{
					externalId: null,
					label: "Hades",
					rawgSlug: null,
					releaseYear: 2020
				}
			]
		);
	});
});

void describe("findUnshareableAssignments", () => {
	const hltb = (gameId: string, externalId = "1") => ({
		gameId,
		source: "hltb" as const,
		externalId
	});

	void it("lets an id be shared only when every game has a variant", () => {
		const assignment = hltb("a");
		const owner = hltb("b");

		assert.equal(
			findUnshareableAssignments([assignment], [owner], new Set(["a"]))
				.size,
			1
		);
		assert.equal(
			findUnshareableAssignments(
				[assignment],
				[owner],
				new Set(["a", "b"])
			).size,
			0
		);
	});

	void it("rejects both games when they claim the same id at once", () => {
		const claims = [hltb("a"), hltb("b"), hltb("c", "2")];
		assert.deepEqual(
			[...findUnshareableAssignments(claims, [], new Set())],
			claims.slice(0, 2)
		);
	});

	void it("does not mix equal ids of different sources", () => {
		assert.equal(
			findUnshareableAssignments(
				[hltb("a")],
				[{ gameId: "b", source: "steam", externalId: "1" }],
				new Set()
			).size,
			0
		);
	});
});

void describe("splitIntoBatches", () => {
	void it("splits without losing the remainder", () => {
		assert.deepEqual(splitIntoBatches([1, 2, 3, 4, 5], 2), [
			[1, 2],
			[3, 4],
			[5]
		]);
		assert.deepEqual(splitIntoBatches([], 2), []);
	});
});
