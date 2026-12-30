import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type BacklogStatus } from "../../../src/backlog/backlog.model";
import { type CompilationPartRun } from "../../../src/backlog/backlog-compilation.interface";
import { decideCompilationPrompt } from "../../../src/backlog/utils/decide-compilation-prompt.util";

let runSequence = 0;

function run(
	status: BacklogStatus,
	overrides: Partial<CompilationPartRun> = {}
): CompilationPartRun {
	runSequence++;
	return {
		id: `run-${String(runSequence).padStart(4, "0")}`,
		gameId: "game",
		status,
		startedAt: null,
		finishedAt: null,
		realDuration: null,
		isPublic: true,
		createdAt: new Date("2026-01-01T00:00:00Z"),
		...overrides
	};
}

function decide(
	finishedPosition: number,
	partRuns: CompilationPartRun[][],
	hasCompilationRun = false
) {
	return decideCompilationPrompt({
		finishedGameId: `part-${finishedPosition}`,
		parts: partRuns.map((runs, position) => ({
			gameId: `part-${position}`,
			position,
			runs
		})),
		hasCompilationRun
	});
}

void describe("decideCompilationPrompt next", () => {
	void it("suggests the first later part without runs", () => {
		assert.deepEqual(decide(0, [[run("completed")], [], []]), {
			type: "next",
			gameId: "part-1"
		});
	});

	void it("skips finished and abandoned parts", () => {
		assert.deepEqual(
			decide(0, [
				[run("completed")],
				[run("completed")],
				[run("abandoned")],
				[]
			]),
			{ type: "next", gameId: "part-3" }
		);
	});

	void it("stays silent and looks no further when the candidate is already open", () => {
		for (const status of ["not_started", "playing", "endless"] as const)
			assert.equal(
				decide(0, [[run("completed")], [run(status)], []]),
				null
			);
	});

	void it("treats a part abandoned once and picked up again as open", () => {
		assert.equal(
			decide(0, [
				[run("completed")],
				[run("abandoned"), run("playing")],
				[]
			]),
			null
		);
	});

	void it("treats a finished part being replayed as finished", () => {
		assert.deepEqual(
			decide(0, [
				[run("completed")],
				[run("completed"), run("playing")],
				[]
			]),
			{ type: "next", gameId: "part-2" }
		);
	});

	void it("never suggests an earlier part", () => {
		assert.equal(decide(2, [[], [], [run("completed")]]), null);
	});

	void it("still suggests the next part when the compilation has a run of its own", () => {
		assert.deepEqual(decide(0, [[run("completed")], []], true), {
			type: "next",
			gameId: "part-1"
		});
	});

	void it("follows position even when the parts arrive unordered", () => {
		assert.deepEqual(
			decideCompilationPrompt({
				finishedGameId: "first",
				parts: [
					{ gameId: "third", position: 9, runs: [] },
					{ gameId: "second", position: 4, runs: [] },
					{ gameId: "first", position: 1, runs: [run("completed")] }
				],
				hasCompilationRun: false
			}),
			{ type: "next", gameId: "second" }
		);
	});
});

void describe("decideCompilationPrompt finish", () => {
	void it("offers to finish when every part is completed, whatever was finished last", () => {
		for (const finished of [0, 1]) {
			const decision = decide(finished, [
				[run("completed")],
				[run("completed")]
			]);
			assert.equal(decision?.type, "finish");
		}
	});

	void it("does not count an abandoned part as finished", () => {
		assert.equal(decide(1, [[run("abandoned")], [run("completed")]]), null);
	});

	void it("does not offer it when the compilation already has a run", () => {
		assert.equal(
			decide(1, [[run("completed")], [run("completed")]], true),
			null
		);
	});

	void it("does not offer it with fewer than two parts", () => {
		assert.equal(decide(0, [[run("completed")]]), null);
	});

	void it("stays silent when the finished game is no longer a part", () => {
		assert.equal(decide(7, [[run("completed")], [run("completed")]]), null);
	});

	void it("stays silent without parts", () => {
		assert.equal(decide(0, []), null);
	});

	void it("uses the last completed run of each part: finishedAt, then createdAt, then id", () => {
		const undated = run("completed", {
			createdAt: new Date("2026-06-01T00:00:00Z")
		});
		const older = run("completed", { finishedAt: "2026-01-01" });
		const latest = run("completed", { finishedAt: "2026-02-01" });
		const sameDayFirst = run("completed", { finishedAt: "2026-03-01" });
		const sameDayLast = run("completed", {
			finishedAt: "2026-03-01",
			createdAt: new Date("2026-03-02T00:00:00Z")
		});
		const twinA = run("completed");
		const twinB = run("completed");

		const decision = decide(0, [
			[undated, latest, older],
			[sameDayLast, sameDayFirst],
			[twinA, twinB]
		]);

		assert.equal(decision?.type, "finish");
		assert.deepEqual(
			decision?.type === "finish" &&
				decision.parts.map(part => part.run.id),
			[latest.id, sameDayLast.id, twinB.id]
		);
	});
});
