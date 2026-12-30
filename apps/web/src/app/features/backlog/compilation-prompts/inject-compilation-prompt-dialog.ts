import {
	afterNextRender,
	DOCUMENT,
	inject,
	Injector,
	signal
} from "@angular/core";
import { injectDialogRef } from "ng-primitives/dialog";

import { problemTitle } from "../../../shared/utils/http-failure";
import { CompilationPromptActions } from "./compilation-prompt-actions";

const PRIMARY_BUTTON_SELECTOR = 'button[data-variant="primary"]';

export function injectCompilationPromptDialog<TData, TResult = void>() {
	const dialogRef = injectDialogRef<TData, TResult>();
	const actions = inject(CompilationPromptActions);
	const busy = signal(false);
	const error = signal("");
	const document = inject(DOCUMENT);
	const injector = inject(Injector);
	let pressedButton: Element | null = null;
	let dialogElement: Element | null = null;

	const restoreFocus = () => {
		const target = pressedButton?.isConnected
			? pressedButton
			: dialogElement?.querySelector(PRIMARY_BUTTON_SELECTOR);
		if (target instanceof HTMLElement) target.focus();
	};

	const start = (): boolean => {
		if (busy()) return false;
		pressedButton = document.activeElement;
		dialogElement = pressedButton?.closest('[role="dialog"]') ?? null;
		busy.set(true);
		error.set("");
		return true;
	};

	const fail = (message: string) => {
		busy.set(false);
		error.set(message);
		afterNextRender({ read: restoreFocus }, { injector });
	};

	const dismiss = () => {
		if (!busy()) dialogRef.close();
	};

	const turnOff = () => {
		if (!start()) return;
		actions.turnPromptsOff().subscribe({
			next: () => dialogRef.close(),
			error: (failure: unknown) =>
				fail(
					problemTitle(failure) ??
						"Couldn't save your choice. Try again."
				)
		});
	};

	return {
		data: dialogRef.data,
		busy: busy.asReadonly(),
		error: error.asReadonly(),
		start,
		fail,
		dismiss,
		turnOff,
		close: (result?: TResult) => dialogRef.close(result)
	};
}
