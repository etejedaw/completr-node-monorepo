import {
	type CompilationPartRun,
	type CompilationTotals
} from "../backlog-compilation.interface";

const HOURS_SCALE = 100;

function sumHours(runs: readonly CompilationPartRun[]) {
	const hours = runs.flatMap(run => run.realDuration ?? []);
	if (hours.length === 0) return null;
	const total = hours.reduce((sum, value) => sum + value, 0);
	return Math.round(total * HOURS_SCALE) / HOURS_SCALE;
}

export function calculateCompilationTotals(
	runs: readonly CompilationPartRun[]
): CompilationTotals {
	const startDates = runs.flatMap(run => run.startedAt ?? []).sort();
	const finishDates = runs.flatMap(run => run.finishedAt ?? []).sort();
	return {
		totalHours: sumHours(runs),
		startedAt: startDates[0] ?? null,
		finishedAt: finishDates.at(-1) ?? null,
		isPublic: runs.every(run => run.isPublic)
	};
}
