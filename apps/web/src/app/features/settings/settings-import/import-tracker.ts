import { DOCUMENT } from "@angular/common";
import { computed, inject, signal } from "@angular/core";
import {
	takeUntilDestroyed,
	toObservable,
	toSignal
} from "@angular/core/rxjs-interop";
import {
	catchError,
	EMPTY,
	exhaustMap,
	fromEvent,
	map,
	type Observable,
	switchMap,
	tap,
	timer
} from "rxjs";

import {
	type LibraryImport,
	type LibraryImportType
} from "../../../core/models";
import { LibraryImportsService } from "../../../core/services/library-imports";
import { type ImportSpace } from "../../../core/services/library-imports.model";
import { ToastService } from "../../../core/services/toast";
import { isMissingImport } from "../../../core/utils/library-import-error-message";
import { reportHttpFailure } from "../../../shared/utils/http-failure";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { isImportActive } from "./import-display";

export const IMPORT_POLL_INTERVAL_MS = 3000;

export function injectImportTracker(
	fetchImport: () => Observable<LibraryImport | null>
) {
	const toast = inject(ToastService);
	const document = inject(DOCUMENT);
	const loader = injectLatestLoader();

	const current = signal<LibraryImport | null>(null);
	const isLoaded = signal(false);
	const isRefreshFailing = signal(false);
	const isMissing = signal(false);

	const isVisible = toSignal(
		fromEvent(document, "visibilitychange").pipe(
			map(() => !document.hidden)
		),
		{ initialValue: !document.hidden }
	);
	const isActive = computed(() => isImportActive(current()));
	const polling = computed(() => {
		if (!isActive()) return "stopped";
		return isVisible() ? "running" : "paused";
	});

	const show = (libraryImport: LibraryImport | null) => {
		current.set(libraryImport);
		isLoaded.set(true);
		isRefreshFailing.set(false);
		isMissing.set(false);
	};

	const markMissing = () => {
		current.set(null);
		isMissing.set(true);
	};

	const pollImport = (initialDelay: number) =>
		timer(initialDelay, IMPORT_POLL_INTERVAL_MS).pipe(
			exhaustMap(() =>
				fetchImport().pipe(
					catchError((error: unknown) => {
						if (isMissingImport(error)) markMissing();
						else isRefreshFailing.set(true);
						return EMPTY;
					})
				)
			)
		);

	let wasPaused = false;
	toObservable(polling)
		.pipe(
			switchMap(state => {
				const isResuming = wasPaused;
				wasPaused = state === "paused";
				if (state !== "running") return EMPTY;
				return pollImport(isResuming ? 0 : IMPORT_POLL_INTERVAL_MS);
			}),
			takeUntilDestroyed()
		)
		.subscribe(show);

	return {
		current: current.asReadonly(),
		isLoaded: isLoaded.asReadonly(),
		isActive,
		isRefreshFailing: isRefreshFailing.asReadonly(),
		isMissing: isMissing.asReadonly(),
		loadFailed: loader.failed,
		load: () =>
			loader.load(fetchImport(), {
				next: show,
				error: error => {
					if (isMissingImport(error)) {
						markMissing();
						return;
					}
					if (!isLoaded()) return;
					reportHttpFailure(
						toast,
						error,
						"Could not refresh your import. Reload the page to see how it's going."
					);
				}
			}),
		replace: (libraryImport: LibraryImport) => {
			loader.cancel();
			show(libraryImport);
		}
	};
}

export function injectLatestImportTracker() {
	const importsService = inject(LibraryImportsService);
	const spaces = signal<Record<LibraryImportType, ImportSpace> | null>(null);
	const tracker = injectImportTracker(() =>
		importsService.latest().pipe(
			tap(({ shelf, wishlist }) =>
				spaces.set({ library: shelf, wishlist })
			),
			map(latest => latest.import)
		)
	);

	return { ...tracker, spaces: spaces.asReadonly() };
}
