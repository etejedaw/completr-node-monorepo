import { earnsCompletionMedal } from "./list-completion";

describe("earnsCompletionMedal", () => {
	it.each([
		{ completed: 0, total: 0, earned: false },
		{ completed: 1, total: 1, earned: false },
		{ completed: 3, total: 3, earned: false },
		{ completed: 4, total: 4, earned: true },
		{ completed: 3, total: 4, earned: false },
		{ completed: 999, total: 1000, earned: false },
		{ completed: 5, total: 4, earned: true },
		{ completed: 4, total: 3, earned: false }
	])(
		"returns $earned for $completed completed of $total",
		({ completed, total, earned }) => {
			expect(earnsCompletionMedal(completed, total)).toBe(earned);
		}
	);
});
