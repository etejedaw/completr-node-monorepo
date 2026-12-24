import { pillsWithinRows } from "./pills-within-rows";

describe("pillsWithinRows", () => {
	const shown = (
		widths: number[],
		pinned: number,
		available = 208,
		maxRows = 3
	) => [...pillsWithinRows({ widths, available, gap: 8, maxRows, pinned })];

	it("shows everything that fits", () => {
		expect(shown(Array(6).fill(100), 0)).toEqual([0, 1, 2, 3, 4, 5]);
	});

	it("cuts at the last pill of the last row", () => {
		expect(shown(Array(9).fill(100), 0)).toEqual([0, 1, 2, 3, 4, 5]);
	});

	it("gives the last place to a chosen pill that was left out", () => {
		expect(shown(Array(9).fill(100), 8)).toEqual([0, 1, 2, 3, 4, 8]);
	});

	it("drops as many pills as a wide chosen one needs", () => {
		expect(shown([...Array(8).fill(100), 208], 8)).toEqual([0, 1, 2, 3, 8]);
	});

	it("keeps the chosen pill even when it is wider than the row", () => {
		expect(shown([100, 100, 100, 500], 3, 208, 1)).toEqual([3]);
	});

	it("shows everything while there is no width to measure", () => {
		expect(shown(Array(9).fill(0), 8, 0)).toHaveLength(9);
	});

	it("works without a chosen pill", () => {
		expect(shown(Array(9).fill(100), -1)).toEqual([0, 1, 2, 3, 4, 5]);
	});
});
