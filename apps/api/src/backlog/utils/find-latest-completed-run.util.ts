import { type CompilationPartRun } from "../backlog-compilation.interface";

function compareMostRecentFirst(a: CompilationPartRun, b: CompilationPartRun) {
	if (a.finishedAt !== b.finishedAt) {
		if (a.finishedAt === null) return 1;
		if (b.finishedAt === null) return -1;
		return a.finishedAt < b.finishedAt ? 1 : -1;
	}
	const createdAtDifference = b.createdAt.getTime() - a.createdAt.getTime();
	if (createdAtDifference !== 0) return createdAtDifference;
	return a.id < b.id ? 1 : -1;
}

export function findLatestCompletedRun(
	runs: readonly CompilationPartRun[]
): CompilationPartRun | null {
	const completed = runs.filter(run => run.status === "completed");
	return completed.sort(compareMostRecentFirst)[0] ?? null;
}
