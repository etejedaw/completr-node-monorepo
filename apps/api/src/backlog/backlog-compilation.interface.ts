import { type Game } from "../games/game.model";
import { type Platform } from "../platforms/platform.model";
import { type BacklogStatus } from "./backlog.model";

export interface CompilationPartRun {
	id: string;
	gameId: string;
	status: BacklogStatus;
	startedAt: string | null;
	finishedAt: string | null;
	realDuration: number | null;
	isPublic: boolean;
	createdAt: Date;
}

export interface CompilationPart {
	gameId: string;
	position: number;
	runs: CompilationPartRun[];
}

export interface FinishedCompilationPart {
	gameId: string;
	run: CompilationPartRun;
}

export interface CompilationProgress {
	finishedGameId: string;
	parts: CompilationPart[];
	hasCompilationRun: boolean;
}

export interface CompilationTotals {
	totalHours: number | null;
	startedAt: string | null;
	finishedAt: string | null;
	isPublic: boolean;
}

export interface NextCompilationPrompt {
	type: "next";
	compilation: Game;
	game: Game;
	platform: Platform;
}

export interface FinishCompilationPrompt extends CompilationTotals {
	type: "finish";
	compilation: Game;
	platform: Platform;
	parts: { game: Game; run: CompilationPartRun }[];
}
