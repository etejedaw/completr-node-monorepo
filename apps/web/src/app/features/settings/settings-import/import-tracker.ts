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
	switchMap,
	timer
} from "rxjs";

import {
	type LibraryImport,
	type LibraryImportType
} from "../../../core/models";
import { LibraryImportsService } from "../../../core/services/library-imports";
import {
	type ImportSpace,
	type LatestLibraryImport
} from "../../../core/services/library-imports.model";
import { ToastService } from "../../../core/services/toast";
import { reportHttpFailure } from "../../../shared/utils/http-failure";
import { injectLatestLoader } from "../../../shared/utils/inject-latest-loader";
import { isImportActive } from "./import-display";

export const IMPORT_POLL_INTERVAL_MS = 3000;

export function injectImportTracker() {
	const importsService = inject(LibraryImportsService);
	const toast = inject(ToastService);
	const document = inject(DOCUMENT);
	const loader = injectLatestLoader();

	const current = signal<LibraryImport | null>(null);
	const spaces = signal<Record<LibraryImportType, ImportSpace> | null>(null);
	const isLoaded = signal(false);
	const isRefreshFailing = signal(false);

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

	const applySnapshot = (latest: LatestLibraryImport) => {
		current.set(latest.import);
		spaces.set({ library: latest.shelf, wishlist: latest.wishlist });
		isLoaded.set(true);
		isRefreshFailing.set(false);
	};

	const pollLatest = (initialDelay: number) =>
		timer(initialDelay, IMPORT_POLL_INTERVAL_MS).pipe(
			exhaustMap(() =>
				importsService.latest().pipe(
					catchError(() => {
						isRefreshFailing.set(true);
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
				return pollLatest(isResuming ? 0 : IMPORT_POLL_INTERVAL_MS);
			}),
			takeUntilDestroyed()
		)
		.subscribe(applySnapshot);

	return {
		current: current.asReadonly(),
		spaces: spaces.asReadonly(),
		isLoaded: isLoaded.asReadonly(),
		isActive,
		isRefreshFailing: isRefreshFailing.asReadonly(),
		loadFailed: loader.failed,
		load: () =>
			loader.load(importsService.latest(), {
				next: applySnapshot,
				error: error => {
					if (!isLoaded()) return;
					reportHttpFailure(
						toast,
						error,
						"Could not refresh your import. Reload the page to see how it's going."
					);
				}
			}),
		refreshQuietly: () =>
			loader.load(importsService.latest(), { next: applySnapshot }),
		replace: (libraryImport: LibraryImport) => {
			loader.cancel();
			current.set(libraryImport);
			isLoaded.set(true);
			isRefreshFailing.set(false);
		},
		showUploadOnly: () => isLoaded.set(true)
	};
}
