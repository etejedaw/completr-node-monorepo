import { MIN_COMPILATION_PARTS_TO_FINISH } from "../backlog.constants";
import { type BacklogStatus } from "../backlog.model";
import {
	type CompilationPart,
	type CompilationProgress,
	type FinishedCompilationPart
} from "../backlog-compilation.interface";
import { type CompilationPromptDecision } from "../backlog-compilation.types";
import { findLatestCompletedRun } from "./find-latest-completed-run.util";

const OPEN_STATUSES: readonly BacklogStatus[] = [
	"not_started",
	"playing",
	"endless"
];

function isFinished(part: CompilationPart) {
	return part.runs.some(run => run.status === "completed");
}

function isOpen(part: CompilationPart) {
	return part.runs.some(run => OPEN_STATUSES.includes(run.status));
}

function isAbandoned(part: CompilationPart) {
	return part.runs.length > 0 && !isFinished(part) && !isOpen(part);
}

function findFinishedParts(parts: CompilationPart[]) {
	return parts.flatMap((part): FinishedCompilationPart[] => {
		const run = findLatestCompletedRun(part.runs);
		return run ? [{ gameId: part.gameId, run }] : [];
	});
}

export function decideCompilationPrompt({
	finishedGameId,
	parts,
	hasCompilationRun
}: CompilationProgress): CompilationPromptDecision {
	const ordered = [...parts].sort((a, b) => a.position - b.position);
	const finishedPart = ordered.find(part => part.gameId === finishedGameId);
	if (!finishedPart) return null;

	const finishedParts = findFinishedParts(ordered);
	if (finishedParts.length === ordered.length) {
		const canFinish =
			ordered.length >= MIN_COMPILATION_PARTS_TO_FINISH &&
			!hasCompilationRun;
		return canFinish ? { type: "finish", parts: finishedParts } : null;
	}

	const candidate = ordered.find(
		part =>
			part.position > finishedPart.position &&
			!isFinished(part) &&
			!isAbandoned(part)
	);
	if (!candidate || isOpen(candidate)) return null;
	return { type: "next", gameId: candidate.gameId };
}
