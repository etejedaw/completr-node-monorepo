import { type HttpErrorResponse } from "@angular/common/http";
import {
	computed,
	DestroyRef,
	inject,
	linkedSignal,
	LOCALE_ID,
	signal
} from "@angular/core";
import { Router } from "@angular/router";

import {
	type GenerateRewindRequest,
	type Rewind
} from "../../../../core/models/rewind.model";
import { ToastService } from "../../../../core/services/toast";
import { isToastedByErrorInterceptor } from "../../../../core/utils/toasted-error-statuses";
import { RewindService } from "../../rewind";
import {
	BLOCKING_GENERATE_ERRORS,
	REWIND_RATE_LIMITED_MESSAGE,
	type RewindGenerateError,
	type RewindGenerateFailure,
	rewindGenerateFailure
} from "../../rewind-errors";
import { aiRecapLimitMessage } from "../../rewind-retry";
import { type RewindGenerateFlowOptions } from "./rewind-generate-flow.model";

const ERRORS_THAT_CHANGE_THE_REWIND: readonly RewindGenerateError[] = [
	"conflict"
];

const ERRORS_THAT_CHANGE_AN_EXISTING_REWIND: readonly RewindGenerateError[] = [
	"limit"
];

const CONFLICT_STATUS = 409;
const RATE_LIMIT_STATUS = 429;

function statusOf(failure: unknown): number {
	return (failure as HttpErrorResponse | undefined)?.status ?? 0;
}

function conflictMessage(failure: unknown, year: number): string {
	const problem = (failure as HttpErrorResponse | undefined)?.error;
	return (
		problem?.detail ??
		problem?.title ??
		`Your ${year} Rewind couldn't be generated. Open it to see why.`
	);
}

const ERRORS_THAT_CHANGE_THE_OWNER_CONTROLS: readonly RewindGenerateError[] = [
	"period_closed",
	"year_requires_premium",
	"premium_required"
];

export function injectRewindGenerateFlow(options: RewindGenerateFlowOptions) {
	const rewindService = inject(RewindService);
	const toast = inject(ToastService);
	const router = inject(Router);
	const locale = inject(LOCALE_ID);
	const destroyRef = inject(DestroyRef);

	const isOpen = signal(false);
	const isPending = signal(false);
	const currentYear = computed(() => options.year());
	const error = linkedSignal<number, RewindGenerateFailure | null>({
		source: currentYear,
		computation: () => null
	});
	const latestRewind = linkedSignal<Rewind | null>(
		() => options.rewind?.() ?? null
	);

	function notifyHost(rewind: Rewind) {
		latestRewind.set(rewind);
		if (!destroyRef.destroyed) options.onGenerated(rewind);
	}

	function announceInBackground(username: string, rewind: Rewind) {
		toast.success(`Your ${rewind.year} Rewind is ready`, {
			action: {
				label: "View",
				run: () =>
					void router.navigate([
						"/user",
						username,
						"rewind",
						rewind.year
					])
			}
		});
	}

	function reloadAfterChange(username: string, year: number) {
		rewindService.getRewind(username, year).subscribe({
			next: rewind => notifyHost(rewind),
			error: () => undefined
		});
	}

	function submit(request: GenerateRewindRequest) {
		if (isPending()) return;
		const username = options.username();
		const year = options.year();
		isPending.set(true);
		error.set(null);
		rewindService.generate(year, request).subscribe({
			next: rewind => {
				isPending.set(false);
				const seenInDialog = isOpen();
				isOpen.set(false);
				notifyHost(rewind);
				if (!seenInDialog) {
					announceInBackground(username, rewind);
				} else if (!destroyRef.destroyed) {
					options.onFinishedInDialog?.(rewind);
				}
			},
			error: (failure: unknown) => {
				isPending.set(false);
				const generateFailure = rewindGenerateFailure(failure);
				const kind = generateFailure.kind;
				if (currentYear() === year) error.set(generateFailure);
				const existingRewindChanged =
					latestRewind() !== null &&
					(ERRORS_THAT_CHANGE_AN_EXISTING_REWIND.includes(kind) ||
						ERRORS_THAT_CHANGE_THE_OWNER_CONTROLS.includes(kind));
				if (
					ERRORS_THAT_CHANGE_THE_REWIND.includes(kind) ||
					existingRewindChanged
				)
					reloadAfterChange(username, year);
				if (isConflictAfterClosing(failure))
					toast.warning(conflictMessage(failure, year));
				if (!isOpen() && statusOf(failure) === RATE_LIMIT_STATUS)
					toast.warning(rateLimitMessage(generateFailure));
				if (shouldToastFailure(failure, kind))
					toast.error(
						`Couldn't generate your ${year} Rewind. Try again.`
					);
			}
		});
	}

	function rateLimitMessage({ kind, retryAt }: RewindGenerateFailure) {
		return kind === "daily_limit"
			? aiRecapLimitMessage(retryAt, new Date(), locale)
			: REWIND_RATE_LIMITED_MESSAGE;
	}

	function isConflictAfterClosing(failure: unknown) {
		return !isOpen() && statusOf(failure) === CONFLICT_STATUS;
	}

	function shouldToastFailure(failure: unknown, kind: RewindGenerateError) {
		return (
			!isOpen() &&
			!isToastedByErrorInterceptor(statusOf(failure)) &&
			!BLOCKING_GENERATE_ERRORS.includes(kind)
		);
	}

	function open() {
		if (!isPending()) error.set(null);
		isOpen.set(true);
	}

	function close() {
		isOpen.set(false);
		if (!isPending()) error.set(null);
	}

	return {
		isOpen: isOpen.asReadonly(),
		isPending: isPending.asReadonly(),
		error: error.asReadonly(),
		latestRewind: latestRewind.asReadonly(),
		open,
		close,
		submit
	};
}
