import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type CompilationPartRun } from "../../../src/backlog/backlog-compilation.interface";
import { calculateCompilationTotals } from "../../../src/backlog/utils/calculate-compilation-totals.util";

function completedRun(
	overrides: Partial<CompilationPartRun> = {}
): CompilationPartRun {
	return {
		id: "run",
		gameId: "game",
		status: "completed",
		startedAt: null,
		finishedAt: null,
		realDuration: null,
		isPublic: true,
		createdAt: new Date("2026-01-01T00:00:00Z"),
		...overrides
	};
}

void describe("calculateCompilationTotals", () => {
	void it("adds the hours without floating point noise and spans the dates", () => {
		assert.deepEqual(
			calculateCompilationTotals([
				completedRun({
					realDuration: 0.1,
					startedAt: "2026-02-01",
					finishedAt: "2026-02-10"
				}),
				completedRun({ realDuration: 0.2, finishedAt: "2026-01-20" }),
				completedRun({ startedAt: "2026-01-05" })
			]),
			{
				totalHours: 0.3,
				startedAt: "2026-01-05",
				finishedAt: "2026-02-10",
				isPublic: true
			}
		);
	});

	void it("answers null when no run has hours or dates", () => {
		assert.deepEqual(calculateCompilationTotals([completedRun()]), {
			totalHours: null,
			startedAt: null,
			finishedAt: null,
			isPublic: true
		});
	});

	void it("is private as soon as one run is private", () => {
		assert.equal(
			calculateCompilationTotals([
				completedRun(),
				completedRun({ isPublic: false })
			]).isPublic,
			false
		);
	});
});
