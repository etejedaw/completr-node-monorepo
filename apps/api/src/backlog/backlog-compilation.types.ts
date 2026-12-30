import {
	type FinishCompilationPrompt,
	type FinishedCompilationPart,
	type NextCompilationPrompt
} from "./backlog-compilation.interface";

export type CompilationPromptDecision =
	| { type: "next"; gameId: string }
	| { type: "finish"; parts: FinishedCompilationPart[] }
	| null;

export type CompilationPrompt =
	NextCompilationPrompt | FinishCompilationPrompt | null;
