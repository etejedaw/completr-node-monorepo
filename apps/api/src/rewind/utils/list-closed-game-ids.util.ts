import { type RewindRun } from "../rewind-run.interface";
import { collectYearRuns } from "./collect-year-runs.util";

export function listClosedGameIds(runs: RewindRun[], year: number): string[] {
	const { finished, abandoned } = collectYearRuns(runs, year);
	return [...new Set([...finished, ...abandoned].map(run => run.gameId))];
}
