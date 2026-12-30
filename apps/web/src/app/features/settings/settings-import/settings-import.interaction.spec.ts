import "@testing-library/jest-dom/vitest";

import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { errorInterceptor } from "../../../core/interceptors/error.interceptor";
import {
	type LibraryImport,
	type LibraryImportRow
} from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { type ImportSpace } from "../../../core/services/library-imports.model";
import { ToastService } from "../../../core/services/toast";
import { IMPORT_POLL_INTERVAL_MS } from "./import-tracker";
import { SettingsImport } from "./settings-import";
import {
	importCounts,
	libraryImport,
	libraryImportRow
} from "./testing/library-import.fixtures";

const BASE = `${environment.apiUrl}/users/me/library-imports`;
const UNLIMITED: ImportSpace = { used: 10, limit: null };
const RUNNING = libraryImport({
	status: "running",
	processedRows: 20,
	completedAt: null
});

const toast = {
	success: vi.fn(),
	warning: vi.fn(),
	error: vi.fn(),
	info: vi.fn(),
	premium: vi.fn()
};

describe("Settings › Import library interaction", () => {
	let http: HttpTestingController;
	let isTabHidden = false;

	beforeEach(() => {
		isTabHidden = false;
		Object.values(toast).forEach(fn => fn.mockReset());
		vi.spyOn(document, "hidden", "get").mockImplementation(
			() => isTabHidden
		);
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: false,
			media: query,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		}));
	});

	afterEach(() => {
		vi.useRealTimers();
		http.verify();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	async function mountPage() {
		const view = await render(SettingsImport, {
			providers: [
				provideRouter([]),
				provideHttpClient(withInterceptors([errorInterceptor])),
				provideHttpClientTesting(),
				{
					provide: AuthService,
					useValue: {
						token: () => null,
						user: () => null,
						refresh: vi.fn(),
						clearSession: vi.fn()
					}
				},
				{ provide: ToastService, useValue: toast }
			]
		});
		http = TestBed.inject(HttpTestingController);
		return view;
	}

	async function renderPage(
		current: LibraryImport | null = null,
		shelf: ImportSpace = UNLIMITED,
		wishlist: ImportSpace = UNLIMITED
	) {
		const view = await mountPage();
		flushLatest(current, shelf, wishlist);
		await view.fixture.whenStable();
		return view;
	}

	async function renderFinished(
		rows: LibraryImportRow[] = [libraryImportRow()],
		current = libraryImport()
	) {
		const view = await renderPage(current);
		if (current.status === "completed" && current.type === "library")
			flushSuggestions();
		flushRows(expectRows(), rows);
		await view.fixture.whenStable();
		return view;
	}

	function flushLatest(
		current: LibraryImport | null,
		shelf: ImportSpace = UNLIMITED,
		wishlist: ImportSpace = UNLIMITED
	) {
		http.expectOne(`${BASE}/latest`).flush({
			data: { import: current, shelf, wishlist }
		});
	}

	function flushSuggestions(games: object[] = []) {
		http.expectOne(`${BASE}/i1/suggestions`).flush({ data: { games } });
	}

	function expectRows(result?: string): TestRequest {
		return http.expectOne(
			req =>
				req.url === `${BASE}/i1/rows` &&
				req.params.get("result") === (result ?? null)
		);
	}

	function flushRows(
		request: TestRequest,
		rows: LibraryImportRow[],
		total = rows.length
	) {
		request.flush({ data: { rows, total } });
	}

	function uploads() {
		return http.match(req => req.method === "POST" && req.url === BASE);
	}

	function fileInput() {
		return screen.getByLabelText<HTMLInputElement>(
			/^Steam (library|wishlist) CSV$/
		);
	}

	function csv(name = "library.csv", content = "game,id\nCeleste,504230") {
		return new File([content], name, { type: "text/csv" });
	}

	function fail(request: TestRequest, status: number, type?: string) {
		request.flush(type ? { type } : null, {
			status,
			statusText: "Error"
		});
	}

	function importButton() {
		return screen.getByRole("button", {
			name: /^(Import (library|wishlist)|Uploading…)$/
		});
	}

	function setTabHidden(hidden: boolean) {
		isTabHidden = hidden;
		document.dispatchEvent(new Event("visibilitychange"));
	}

	const user = userEvent.setup({ applyAccept: false });

	it("uploads once on a double click and shows the progress", async () => {
		await renderPage();
		expect(importButton()).toBeDisabled();

		await user.upload(fileInput(), csv());
		expect(screen.getByText("library.csv")).toBeInTheDocument();
		await user.dblClick(importButton());

		const [upload, ...repeated] = uploads();
		expect(repeated).toHaveLength(0);
		expect(upload.request.params.get("is_public")).toBe("true");
		expect(importButton()).toBeDisabled();
		upload.flush({ data: { import: RUNNING } });

		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
		expect(screen.getByText(/You can close this page/)).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Import another file" })
		).toBeDisabled();
	});

	it("sends the games hidden from the profile when the switch is off", async () => {
		await renderPage();

		await user.click(
			screen.getByRole("switch", {
				name: "Show these games on my profile"
			})
		);
		await user.upload(fileInput(), csv());
		await user.click(importButton());

		const [upload] = uploads();
		expect(upload.request.params.get("is_public")).toBe("false");
		upload.flush({ data: { import: RUNNING } });
	});

	it("rejects a wrong or oversized file without uploading it", async () => {
		await renderPage();

		await user.upload(
			fileInput(),
			new File(["x"], "photo.png", { type: "image/png" })
		);
		expect(screen.getByRole("alert")).toHaveTextContent("isn't a CSV file");
		expect(importButton()).toBeDisabled();

		await user.upload(
			fileInput(),
			csv("big.csv", "x".repeat(1024 * 1024 + 1))
		);
		expect(screen.getByRole("alert")).toHaveTextContent("larger than 1 MB");
		expect(importButton()).toBeDisabled();

		await user.upload(fileInput(), csv());
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(importButton()).toBeEnabled();
	});

	it("lets the same file be chosen again after the API rejects it", async () => {
		await renderPage();
		const file = csv();

		await user.upload(fileInput(), file);
		await user.click(importButton());
		fail(uploads()[0], 400, "LIBRARY_IMPORT_INVALID_FILE");
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"couldn't read that file"
		);
		expect(importButton()).toBeDisabled();
		expect(fileInput().value).toBe("");

		await user.upload(fileInput(), file);
		await user.click(importButton());
		uploads()[0].flush({ data: { import: RUNNING } });
		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
	});

	it("keeps the chosen file after reaching the daily maximum and explains it once", async () => {
		await renderPage();

		await user.upload(fileInput(), csv());
		await user.click(importButton());
		fail(uploads()[0], 429, "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED");

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"maximum of 5 imports a day. Try again tomorrow."
		);
		expect(toast.warning).not.toHaveBeenCalled();
		expect(importButton()).toBeEnabled();
	});

	it("shows the import that is already running when another tab started it", async () => {
		await renderPage();

		await user.upload(fileInput(), csv());
		await user.click(importButton());
		fail(uploads()[0], 409, "LIBRARY_IMPORT_ALREADY_ACTIVE");
		await waitFor(() => flushLatest(RUNNING));

		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
		expect(toast.info).toHaveBeenCalledTimes(1);
		expect(toast.warning).not.toHaveBeenCalled();
	});

	it("finishes the upload after leaving the page and recovers it on return", async () => {
		const first = await renderPage();
		await user.upload(fileInput(), csv());
		await user.click(importButton());
		first.fixture.destroy();

		const [upload] = uploads();
		expect(upload.cancelled).toBe(false);

		const second = TestBed.createComponent(SettingsImport);
		document.body.appendChild(second.nativeElement);
		second.detectChanges();
		expect(
			within(second.nativeElement).getByRole("button", {
				name: "Uploading…"
			})
		).toBeDisabled();
		upload.flush({ data: { import: RUNNING } });
		second.detectChanges();

		expect(
			within(second.nativeElement).getByText("20 of 60 games checked")
		).toBeInTheDocument();
		second.destroy();
	});

	it("shows the space left only when My Shelf has a limit", async () => {
		await renderPage(null, { used: 12, limit: 50 });

		expect(
			screen.getByText(/You have space for 38 games/)
		).toBeInTheDocument();
	});

	it("warns when My Shelf is already full, even over the limit", async () => {
		await renderPage(null, { used: 60, limit: 50 });

		expect(screen.getByText(/My Shelf is full/)).toBeInTheDocument();
		expect(screen.queryByText(/You have space/)).not.toBeInTheDocument();
	});

	describe("with a wishlist", () => {
		const WISHLIST_IMPORT = libraryImport({
			type: "wishlist",
			totalRows: 50,
			processedRows: 50,
			counts: importCounts({ added: 19, already_owned: 31 })
		});

		function pickType(name: "Library" | "Wishlist") {
			return user.click(screen.getByRole("radio", { name }));
		}

		it("uploads it as a wishlist, with its own steps and space and no visibility switch", async () => {
			await renderPage(
				null,
				{ used: 250, limit: 250 },
				{ used: 5, limit: 20 }
			);

			await pickType("Wishlist");

			expect(
				screen.getByRole("link", { name: /Steam tools/ })
			).toHaveAttribute(
				"href",
				"https://www.lorenzostanco.com/lab/steam/wishlist/"
			);
			expect(screen.queryByRole("switch")).not.toBeInTheDocument();
			expect(
				screen.getByText(/You have space for 15 games/)
			).toHaveTextContent("Want to Get");
			await user.upload(fileInput(), csv("wishlist.csv"));
			await user.dblClick(importButton());
			const [upload, ...repeated] = uploads();
			expect(repeated).toHaveLength(0);
			expect(upload.request.params.get("type")).toBe("wishlist");
			upload.flush({
				data: { import: { ...RUNNING, type: "wishlist" } }
			});

			expect(
				await screen.findByRole("heading", {
					name: "Importing your wishlist"
				})
			).toBeInTheDocument();
		});

		it("keeps the file when it belongs to the other option, so switching is enough", async () => {
			await renderPage();
			await user.upload(fileInput(), csv("wishlist.csv"));
			await user.click(importButton());
			fail(uploads()[0], 400, "LIBRARY_IMPORT_TYPE_MISMATCH");
			expect(await screen.findByRole("alert")).toHaveTextContent(
				"Switch between Library and Wishlist"
			);

			await pickType("Wishlist");

			expect(screen.queryByRole("alert")).not.toBeInTheDocument();
			expect(screen.getByText("wishlist.csv")).toBeInTheDocument();
			await user.click(importButton());
			const [upload] = uploads();
			expect(upload.request.params.get("type")).toBe("wishlist");
			upload.flush({ data: { import: RUNNING } });
		});

		it("does not switch while the file uploads", async () => {
			await renderPage();
			await user.upload(fileInput(), csv());
			await user.click(importButton());

			screen.getByRole("radio", { name: "Wishlist" }).click();

			expect(
				screen.getByRole("radio", { name: "Library" })
			).toBeChecked();
			uploads()[0].flush({ data: { import: RUNNING } });
		});

		it("talks about Want to Get in the result and in the undo, without suggestions", async () => {
			const { fixture } = await renderFinished(
				[libraryImportRow({ result: "already_owned" })],
				WISHLIST_IMPORT
			);

			expect(
				screen.getAllByText("Already on Want to Get").length
			).toBeGreaterThan(0);
			expect(screen.queryByText(/on your profile/)).toBeNull();
			await user.click(
				screen.getByRole("button", { name: "Undo import" })
			);
			const dialog = await screen.findByRole("dialog");
			expect(dialog).toHaveTextContent("Want to Get");
			expect(dialog).not.toHaveTextContent("My Shelf");
			await user.click(
				within(dialog).getByRole("button", { name: "Undo import" })
			);
			const undone = libraryImport({
				type: "wishlist",
				status: "undone"
			});
			http.expectOne(`${BASE}/i1/undo`).flush({
				data: { removed: 19, kept: 0, import: undone }
			});
			await fixture.whenStable();
			flushLatest(undone);
			flushRows(expectRows(), []);

			expect(
				await screen.findByText("Removed 19 games from Want to Get.")
			).toBeInTheDocument();
		});

		it("starts on the wishlist when that import stopped early", async () => {
			await renderFinished(
				[],
				libraryImport({ type: "wishlist", status: "failed" })
			);

			expect(
				screen.getByRole("radio", { name: "Wishlist" })
			).toBeChecked();
		});
	});

	it("offers a retry when the page can't load", async () => {
		await mountPage();
		fail(http.expectOne(`${BASE}/latest`), 500);

		await user.click(
			await screen.findByRole("button", { name: "Try again" })
		);
		flushLatest(null);

		await waitFor(() => expect(importButton()).toBeInTheDocument());
	});

	describe("while the import runs", () => {
		beforeEach(() =>
			vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
		);

		async function tick(ms = IMPORT_POLL_INTERVAL_MS) {
			await vi.advanceTimersByTimeAsync(ms);
		}

		it("refreshes until it finishes and then stops asking", async () => {
			const { fixture } = await renderPage(RUNNING);

			await tick();
			flushLatest({ ...RUNNING, processedRows: 41 });
			fixture.detectChanges();
			expect(
				screen.getByText("41 of 60 games checked")
			).toBeInTheDocument();

			await tick();
			flushLatest(libraryImport());
			fixture.detectChanges();
			flushSuggestions();
			flushRows(expectRows(), [libraryImportRow()]);
			fixture.detectChanges();

			expect(
				screen.getByRole("heading", { name: "Import finished" })
			).toBeInTheDocument();
			await tick(IMPORT_POLL_INTERVAL_MS * 5);
			http.expectNone(`${BASE}/latest`);
		});

		it("never overlaps refreshes when the API is slow", async () => {
			await renderPage(RUNNING);

			await tick(IMPORT_POLL_INTERVAL_MS * 4);

			flushLatest(RUNNING);
		});

		it("pauses with the tab hidden and refreshes at once on return", async () => {
			const { fixture } = await renderPage(RUNNING);

			setTabHidden(true);
			fixture.detectChanges();
			await tick(IMPORT_POLL_INTERVAL_MS * 5);
			http.expectNone(`${BASE}/latest`);

			setTabHidden(false);
			fixture.detectChanges();
			await tick(0);
			flushLatest(RUNNING);
		});

		it("stops when leaving the page", async () => {
			const { fixture } = await renderPage(RUNNING);

			fixture.destroy();
			await tick(IMPORT_POLL_INTERVAL_MS * 3);

			http.expectNone(`${BASE}/latest`);
		});

		it("says a refresh failed and keeps trying", async () => {
			const { fixture } = await renderPage(RUNNING);

			await tick();
			fail(http.expectOne(`${BASE}/latest`), 429);
			fixture.detectChanges();
			expect(
				screen.getByText(/can't refresh the progress/)
			).toBeInTheDocument();
			expect(toast.warning).not.toHaveBeenCalled();

			await tick();
			flushLatest(RUNNING);
			fixture.detectChanges();
			expect(
				screen.queryByText(/can't refresh the progress/)
			).not.toBeInTheDocument();
		});
	});

	describe("with a finished import", () => {
		const CELESTE = {
			id: "g1",
			code: "celeste",
			title: "Celeste",
			coverUrl: null,
			backgroundUrl: null
		};

		function log() {
			return screen.getByRole("list", { name: "Imported games" });
		}

		function filterBy(name: RegExp) {
			return screen.getByRole("radio", { name });
		}

		it("explains each row in plain words and links the game", async () => {
			await renderFinished([
				libraryImportRow({
					id: "r1",
					title: "celeste™",
					result: "added",
					game: CELESTE
				}),
				libraryImportRow({
					id: "r2",
					title: "Valve Pack",
					reason: "possible_compilation"
				})
			]);

			expect(
				within(log()).getByRole("link", { name: "Celeste" })
			).toHaveAttribute("href", "/games/celeste");
			expect(
				within(log()).getByText("In your file: celeste™")
			).toBeInTheDocument();
			expect(
				within(log()).getByText(/looks like a pack/)
			).toBeInTheDocument();
			expect(
				within(log()).getAllByRole("button", { name: /Pick the game/ })
			).toHaveLength(1);
		});

		it("keeps the last filter when they change quickly", async () => {
			const { fixture } = await renderFinished();

			await user.click(filterBy(/Not found/));
			const notFound = expectRows("not_found");
			await user.click(filterBy(/Needs your pick/));
			const ambiguous = expectRows("ambiguous");

			expect(notFound.cancelled).toBe(true);
			flushRows(ambiguous, [
				libraryImportRow({ title: "Prey", result: "ambiguous" })
			]);
			await fixture.whenStable();
			expect(within(log()).getByText("Prey")).toBeInTheDocument();
		});

		it("asks for the next page and starts over when the filter changes", async () => {
			const { fixture } = await renderPage(libraryImport());
			flushSuggestions();
			flushRows(expectRows(), [libraryImportRow()], 60);
			await fixture.whenStable();

			await user.click(screen.getByRole("button", { name: "Next page" }));
			const second = expectRows();
			expect(second.request.params.get("offset")).toBe("25");
			flushRows(second, [libraryImportRow({ id: "r26" })], 60);

			await user.click(filterBy(/Not found/));
			const filtered = expectRows("not_found");
			expect(filtered.request.params.get("offset")).toBe("0");
			flushRows(filtered, []);
		});

		it("adds the chosen candidate once and updates the row", async () => {
			const { fixture } = await renderFinished([
				libraryImportRow({ title: "Prey", result: "ambiguous" })
			]);

			await user.click(
				screen.getByRole("button", { name: "Pick the game for Prey" })
			);
			http.expectOne(`${BASE}/i1/rows/r1/candidates`).flush({
				data: {
					games: [
						{
							...CELESTE,
							id: "g2",
							title: "Prey",
							releaseAt: "2006-07-11"
						},
						{
							...CELESTE,
							id: "g3",
							title: "Prey",
							releaseAt: "2017-05-05"
						}
					]
				}
			});
			const dialog = await screen.findByRole("dialog", { name: "Prey" });
			await user.dblClick(
				await within(dialog).findByRole("button", {
					name: "Select Prey (2017)"
				})
			);

			const [resolve, ...repeated] = http.match(
				`${BASE}/i1/rows/r1/resolve`
			);
			expect(repeated).toHaveLength(0);
			expect(resolve.request.body).toEqual({ gameId: "g3" });
			const updated = libraryImport({
				counts: importCounts({ added: 58, not_found: 2 })
			});
			resolve.flush({
				data: {
					row: libraryImportRow({
						title: "Prey",
						result: "added",
						game: { ...CELESTE, id: "g3", title: "Prey" }
					}),
					import: updated
				}
			});
			await fixture.whenStable();
			flushLatest(updated);
			flushSuggestions();

			await waitFor(() =>
				expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
			);
			expect(
				within(log()).getByRole("link", { name: "Prey" })
			).toBeInTheDocument();
			expect(toast.success).toHaveBeenCalledWith(
				"Prey added to My Shelf."
			);
		});

		it("goes straight to the catalog search when there are no candidates", async () => {
			await renderFinished();

			await user.click(
				screen.getByRole("button", {
					name: "Pick the game for Celeste"
				})
			);
			http.expectOne(`${BASE}/i1/rows/r1/candidates`).flush({
				data: { games: [] }
			});

			const dialog = await screen.findByRole("dialog", {
				name: "Celeste"
			});
			expect(
				await within(dialog).findByPlaceholderText(
					"Search games by title..."
				)
			).toHaveValue("Celeste");
			await user.click(
				within(dialog).getByRole("button", { name: "Close Celeste" })
			);
			await waitFor(() =>
				expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
			);
		});

		it("refreshes when the row was already resolved in another tab", async () => {
			const { fixture } = await renderFinished();

			await user.click(
				screen.getByRole("button", {
					name: "Pick the game for Celeste"
				})
			);
			http.expectOne(`${BASE}/i1/rows/r1/candidates`).flush({
				data: { games: [{ ...CELESTE, releaseAt: null }] }
			});
			await user.click(
				await screen.findByRole("button", { name: "Select Celeste" })
			);
			fail(
				http.expectOne(`${BASE}/i1/rows/r1/resolve`),
				409,
				"LIBRARY_IMPORT_ROW_ALREADY_RESOLVED"
			);
			await fixture.whenStable();
			flushLatest(libraryImport());
			flushRows(expectRows(), [
				libraryImportRow({ result: "added", game: CELESTE })
			]);

			expect(toast.warning).toHaveBeenCalledTimes(1);
			await waitFor(() =>
				expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
			);
		});

		it("shows when it finished without seconds", async () => {
			await renderFinished();

			expect(
				screen.getByText(
					/^Library · Dec 1, 2026 · \d{2}:\d{2} · Shown on your profile$/
				)
			).toBeInTheDocument();
		});

		it("keeps the general rate limit message when retrying", async () => {
			await renderFinished();

			await user.click(
				screen.getByRole("button", { name: /Retry missing games/ })
			);
			fail(http.expectOne(`${BASE}/i1/retry`), 429);

			await waitFor(() =>
				expect(toast.warning).toHaveBeenCalledWith(
					expect.stringContaining("Wait a few minutes")
				)
			);
			expect(toast.warning).toHaveBeenCalledTimes(1);
		});

		it("retries once and goes back to the progress", async () => {
			await renderFinished();

			await user.dblClick(
				screen.getByRole("button", { name: /Retry missing games/ })
			);
			const retries = http.match(`${BASE}/i1/retry`);
			expect(retries).toHaveLength(1);
			retries[0].flush({ data: { import: RUNNING } });

			expect(
				await screen.findByText("20 of 60 games checked")
			).toBeInTheDocument();
			expect(
				screen.queryByRole("list", { name: "Imported games" })
			).not.toBeInTheDocument();
		});

		it("undoes only after confirming and tells what was kept", async () => {
			const { fixture } = await renderFinished();

			await user.click(
				screen.getByRole("button", { name: /Undo import/ })
			);
			const dialog = await screen.findByRole("dialog", {
				name: "Undo this import?"
			});
			expect(dialog).toHaveTextContent("edited since");
			await user.dblClick(
				within(dialog).getByRole("button", { name: "Undo import" })
			);
			const undos = http.match(`${BASE}/i1/undo`);
			expect(undos).toHaveLength(1);
			const undone = libraryImport({
				status: "undone",
				counts: importCounts({ undone: 55, added: 2 })
			});
			undos[0].flush({ data: { removed: 55, kept: 2, import: undone } });
			await fixture.whenStable();
			flushLatest(undone);
			flushRows(expectRows(), []);

			expect(
				await screen.findByText(
					"Removed 55 games from My Shelf. Kept 2 games you had edited."
				)
			).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: /Undo import/ })
			).not.toBeInTheDocument();
			expect(importButton()).toBeInTheDocument();
		});

		it("downloads the log once and reports a failure", async () => {
			await renderFinished();

			await user.dblClick(
				screen.getByRole("button", { name: /Download log/ })
			);
			const downloads = http.match(`${BASE}/i1/rows/export`);
			expect(downloads).toHaveLength(1);
			downloads[0].flush(new Blob([""]), {
				status: 500,
				statusText: "Error"
			});

			await waitFor(() =>
				expect(toast.error).toHaveBeenCalledWith(
					"Could not download the log. Please try again."
				)
			);
		});

		it("offers the best games to add to My Games and warns about pending data", async () => {
			const { fixture } = await renderPage(
				libraryImport({ hasNewCatalogGames: true })
			);
			flushSuggestions([{ ...CELESTE, releaseAt: null, ratio: 11.5 }]);
			flushRows(expectRows(), []);
			await fixture.whenStable();

			const best = screen.getByRole("region", {
				name: "The best you already own"
			});
			expect(best).toHaveTextContent("11.5");
			expect(best).toHaveTextContent("arrive later");
			await user.click(
				within(best).getAllByRole("button", {
					name: "Add Celeste to My Games"
				})[0]
			);
			const lookup = http.expectOne(
				req =>
					req.url === `${environment.apiUrl}/users/me/backlog` &&
					req.params.get("game_id") === "g1"
			);
			fixture.destroy();
			fail(lookup, 401);
			http.match(() => true);
		});
	});
});
