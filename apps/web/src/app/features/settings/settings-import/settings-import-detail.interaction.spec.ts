import "@testing-library/jest-dom/vitest";

import { HttpTestingController } from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, RouterOutlet } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import {
	type LibraryImport,
	type LibraryImportRow
} from "../../../core/models";
import { WishlistService } from "../../wishlist/wishlist";
import { IMPORT_POLL_INTERVAL_MS } from "./import-tracker";
import { SettingsImportDetail } from "./settings-import-detail";
import {
	fail,
	flushRows,
	importApi,
	IMPORTS_URL as BASE,
	importScreenProviders,
	NOTICE_KEY,
	restoreImportBrowser,
	RUNNING,
	stubImportBrowser,
	toast
} from "./testing/import-screen.testing";
import {
	importCounts,
	libraryImport,
	libraryImportRow
} from "./testing/library-import.fixtures";

@Component({
	selector: "app-import-detail-host",
	imports: [RouterOutlet],
	template: `<router-outlet />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class ImportDetailHost {}

@Component({
	selector: "app-stub-import",
	template: `<p>Import library page</p>`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class StubImport {}

const routes = [
	{ path: "settings/import", component: StubImport },
	{ path: "settings/import/:importId", component: SettingsImportDetail }
];

describe("Settings › Import detail interaction", () => {
	let http: HttpTestingController;
	let api: ReturnType<typeof importApi>;
	let browser: ReturnType<typeof stubImportBrowser>;

	beforeEach(() => {
		browser = stubImportBrowser();
	});

	afterEach(() => {
		http.verify();
		restoreImportBrowser();
	});

	async function mountDetail(importId = "i1") {
		const view = await render(ImportDetailHost, {
			routes,
			initialRoute: `/settings/import/${importId}`,
			providers: importScreenProviders()
		});
		http = TestBed.inject(HttpTestingController);
		api = importApi(http);
		return view;
	}

	async function renderDetail(current: LibraryImport) {
		const view = await mountDetail(current.id);
		api.flushImport(current);
		await view.fixture.whenStable();
		return view;
	}

	async function renderFinished(
		rows: LibraryImportRow[] = [libraryImportRow()],
		current = libraryImport()
	) {
		const view = await renderDetail(current);
		if (current.status === "completed" && current.type === "library")
			api.flushSuggestions();
		flushRows(api.rows(), rows);
		await view.fixture.whenStable();
		return view;
	}

	const user = userEvent.setup();

	it("links back to Import library", async () => {
		await renderFinished();

		await user.click(
			screen.getByRole("link", { name: "Back to Import library" })
		);

		expect(
			await screen.findByText("Import library page")
		).toBeInTheDocument();
	});

	it.each([
		[
			"does not exist or belongs to someone else",
			404,
			"LIBRARY_IMPORT_NOT_FOUND"
		],
		["is not valid", 422, "COMMON_SCHEMA_INVALID"]
	])("says it wasn't found when the id %s", async (_case, status, type) => {
		const { fixture } = await mountDetail("garbage");
		http.expectOne(`${BASE}/garbage`).flush(
			{ type, issues: [{ path: "importId", message: "Invalid UUID" }] },
			{ status, statusText: "Error" }
		);
		await fixture.whenStable();

		expect(
			screen.getByRole("heading", {
				name: "We couldn't find this import"
			})
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "See all your imports" })
		).toHaveAttribute("href", "/settings/import");
		expect(
			screen.queryByRole("button", { name: "Try again" })
		).not.toBeInTheDocument();
		expect(toast.warning).not.toHaveBeenCalled();
	});

	it("offers a retry, not a missing import, when the server fails", async () => {
		await mountDetail();
		fail(http.expectOne(`${BASE}/i1`), 500);

		await user.click(
			await screen.findByRole("button", { name: "Try again" })
		);
		api.flushImport(RUNNING);

		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
	});

	describe("when moving to another import", () => {
		const SECOND = libraryImport({
			id: "i2",
			counts: importCounts({ added: 3 }),
			totalRows: 3
		});

		it("drops the slow answer of the first one", async () => {
			const { fixture } = await mountDetail();
			const first = http.expectOne(`${BASE}/i1`);

			await TestBed.inject(Router).navigateByUrl("/settings/import/i2");
			fixture.detectChanges();

			expect(first.cancelled).toBe(true);
			api.flushImport({ ...RUNNING, id: "i2" });
			expect(
				await screen.findByText("20 of 60 games checked")
			).toBeInTheDocument();
		});

		it("starts clean, without the filter, the undo dialog or the games of the first one", async () => {
			const { fixture } = await renderFinished([
				libraryImportRow({ title: "Only in the first" })
			]);
			await user.click(screen.getByRole("radio", { name: /Not found/ }));
			const slowRows = api.rows("not_found");
			await user.click(
				screen.getByRole("button", { name: "Undo import" })
			);
			await screen.findByRole("dialog");

			await TestBed.inject(Router).navigateByUrl("/settings/import/i2");
			fixture.detectChanges();
			expect(slowRows.cancelled).toBe(true);
			expect(
				screen.queryByText("Only in the first")
			).not.toBeInTheDocument();
			api.flushImport(SECOND);
			await fixture.whenStable();
			api.flushSuggestions([], "i2");
			flushRows(api.rows(null, "i2"), [
				libraryImportRow({ id: "r9", title: "Only in the second" })
			]);

			expect(
				await screen.findByText("Only in the second")
			).toBeInTheDocument();
			await waitFor(() =>
				expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
			);
		});
	});

	it("talks about Want to Get in a wishlist, without suggestions, and refreshes its games", async () => {
		const forgetLoadedIds = vi.spyOn(
			WishlistService.prototype,
			"forgetLoadedIds"
		);
		const { fixture } = await renderFinished(
			[libraryImportRow({ result: "already_owned" })],
			libraryImport({
				type: "wishlist",
				totalRows: 50,
				processedRows: 50,
				counts: importCounts({ added: 19, already_owned: 31 })
			})
		);

		expect(
			screen.getAllByText("Already on Want to Get").length
		).toBeGreaterThan(0);
		expect(screen.queryByText(/on your profile/)).toBeNull();
		await user.click(screen.getByRole("button", { name: "Undo import" }));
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
		flushRows(api.rows(), []);

		expect(
			await screen.findByText("Removed 19 games from Want to Get.")
		).toBeInTheDocument();
		expect(forgetLoadedIds).toHaveBeenCalledTimes(2);
	});

	describe("while the import runs", () => {
		beforeEach(() =>
			vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
		);

		async function tick(ms = IMPORT_POLL_INTERVAL_MS) {
			await vi.advanceTimersByTimeAsync(ms);
		}

		it("refreshes until it finishes and then stops asking", async () => {
			const { fixture } = await renderDetail(RUNNING);

			await tick();
			api.flushImport({ ...RUNNING, processedRows: 41 });
			fixture.detectChanges();
			expect(
				screen.getByText("41 of 60 games checked")
			).toBeInTheDocument();

			await tick();
			api.flushImport(libraryImport());
			fixture.detectChanges();
			api.flushSuggestions();
			flushRows(api.rows(), [libraryImportRow()]);
			fixture.detectChanges();

			expect(
				screen.getByRole("heading", { name: "Import finished" })
			).toBeInTheDocument();
			await tick(IMPORT_POLL_INTERVAL_MS * 5);
			http.expectNone(`${BASE}/i1`);
		});

		it("never overlaps refreshes when the API is slow", async () => {
			await renderDetail(RUNNING);

			await tick(IMPORT_POLL_INTERVAL_MS * 4);

			api.flushImport(RUNNING);
		});

		it("pauses with the tab hidden and refreshes at once on return", async () => {
			const { fixture } = await renderDetail(RUNNING);

			browser.setTabHidden(true);
			fixture.detectChanges();
			await tick(IMPORT_POLL_INTERVAL_MS * 5);
			http.expectNone(`${BASE}/i1`);

			browser.setTabHidden(false);
			fixture.detectChanges();
			await tick(0);
			api.flushImport(RUNNING);
		});

		it("stops when leaving the page", async () => {
			const { fixture } = await renderDetail(RUNNING);

			fixture.destroy();
			await tick(IMPORT_POLL_INTERVAL_MS * 3);

			http.expectNone(`${BASE}/i1`);
		});

		it("says a refresh failed and keeps trying", async () => {
			const { fixture } = await renderDetail(RUNNING);

			await tick();
			fail(http.expectOne(`${BASE}/i1`), 429);
			fixture.detectChanges();
			expect(
				screen.getByText(/can't refresh the progress/)
			).toBeInTheDocument();
			expect(toast.warning).not.toHaveBeenCalled();

			await tick();
			api.flushImport(RUNNING);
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
			const notFound = api.rows("not_found");
			await user.click(filterBy(/Needs your pick/));
			const ambiguous = api.rows("ambiguous");

			expect(notFound.cancelled).toBe(true);
			flushRows(ambiguous, [
				libraryImportRow({ title: "Prey", result: "ambiguous" })
			]);
			await fixture.whenStable();
			expect(within(log()).getByText("Prey")).toBeInTheDocument();
		});

		it("asks for the next page and starts over when the filter changes", async () => {
			const { fixture } = await renderDetail(libraryImport());
			api.flushSuggestions();
			flushRows(api.rows(), [libraryImportRow()], 60);
			await fixture.whenStable();

			await user.click(screen.getByRole("button", { name: "Next page" }));
			const second = api.rows();
			expect(second.request.params.get("offset")).toBe("25");
			flushRows(second, [libraryImportRow({ id: "r26" })], 60);

			await user.click(filterBy(/Not found/));
			const filtered = api.rows("not_found");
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
			api.flushSuggestions();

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
			api.flushImport(libraryImport());
			flushRows(api.rows(), [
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
			expect(localStorage.getItem(NOTICE_KEY)).toBe("i1");

			expect(
				await screen.findByText("20 of 60 games checked")
			).toBeInTheDocument();
			expect(
				screen.queryByRole("list", { name: "Imported games" })
			).not.toBeInTheDocument();
		});

		it("remembers a retry even when the user leaves before it answers", async () => {
			const { fixture } = await renderFinished();
			await user.click(
				screen.getByRole("button", { name: /Retry missing games/ })
			);
			const retry = http.expectOne(`${BASE}/i1/retry`);

			fixture.destroy();
			expect(retry.cancelled).toBe(false);
			retry.flush({ data: { import: RUNNING } });

			expect(localStorage.getItem(NOTICE_KEY)).toBe("i1");
		});

		it("undoes only after confirming, tells what was kept and clears its notice", async () => {
			localStorage.setItem(NOTICE_KEY, "i1");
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
			flushRows(api.rows(), []);

			expect(
				await screen.findByText(
					"Removed 55 games from My Shelf. Kept 2 games you had edited."
				)
			).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: /Undo import/ })
			).not.toBeInTheDocument();
			expect(localStorage.getItem(NOTICE_KEY)).toBeNull();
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
			const { fixture } = await renderDetail(
				libraryImport({ hasNewCatalogGames: true })
			);
			api.flushSuggestions([
				{ ...CELESTE, releaseAt: null, ratio: 11.5 }
			]);
			flushRows(api.rows(), []);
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
