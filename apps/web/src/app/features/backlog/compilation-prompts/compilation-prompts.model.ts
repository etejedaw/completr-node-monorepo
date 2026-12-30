import { type BacklogEntry, type Game } from "../../../core/models";
import {
	type CompilationFinishPrompt,
	type CompilationNextPrompt
} from "../backlog.model";

export interface SavedRun {
	run: BacklogEntry;
	previousStatus: string | null;
	reviewFollows?: boolean;
}

export interface CompilationNextDialogData {
	prompt: CompilationNextPrompt;
}

export type CompilationNextDialogResult = Game;

export interface CompilationFinishDialogData {
	backlogId: string;
	requestedByUser?: boolean;
	prompt: CompilationFinishPrompt;
}
