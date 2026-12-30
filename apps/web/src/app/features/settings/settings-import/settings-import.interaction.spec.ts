import "@testing-library/jest-dom/vitest";

import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type LibraryImport } from "../../../core/models";
import { type ImportSpace } from "../../../core/services/library-imports.model";
import { IMPORT_POLL_INTERVAL_MS } from "./import-tracker";
import { SettingsImport } from "./settings-import";
import {
	fail,
	importApi,
	importButton,
	IMPORTS_URL as BASE,
	importScreenProviders,
	NOTICE_KEY,
	restoreImportBrowser,
	RUNNING,
	stubImportBrowser,
	toast
} from "./testing/import-screen.testing";
import { importCounts, libraryImport } from "./testing/library-import.fixtures";

interface PageAnswers {
	shelf?: ImportSpace;
	wishlist?: ImportSpace;
	imports?: LibraryImport[];
	total?: number;
}

describe("Settings › Import library interaction", () => {
	let http: HttpTestingController;
	let api: ReturnType<typeof importApi>;
	let browser: ReturnType<typeof stubImportBrowser>;

	beforeEach(() => {
		browser = stubImportBrowser();
	});

	afterEach(() => {
		http.match(req => req.method === "GET" && req.url === BASE);
		http.verify();
		restoreImportBrowser();
	});

	async function mountPage() {
		const view = await render(SettingsImport, {
			providers: [provideRouter([]), ...importScreenProviders()]
		});
		http = TestBed.inject(HttpTestingController);
		api = importApi(http);
		return view;
	}

	async function renderPage(
		current: LibraryImport | null = null,
		{
			shelf,
			wishlist,
			imports = current ? [current] : [],
			total
		}: PageAnswers = {}
	) {
		const view = await mountPage();
		api.flushLatest(current, shelf, wishlist);
		await view.fixture.whenStable();
		api.flushHistory(imports, total);
		await view.fixture.whenStable();
		return view;
	}

	function fileInput() {
		return screen.getByLabelText<HTMLInputElement>(
			/^Steam (library|wishlist) CSV$/
		);
	}

	function csv(name = "library.csv", content = "game,id\nCeleste,504230") {
		return new File([content], name, { type: "text/csv" });
	}

	const user = userEvent.setup({ applyAccept: false });

	it("uploads once on a double click and shows the progress", async () => {
		await renderPage();
		expect(importButton()).toBeDisabled();

		await user.upload(fileInput(), csv());
		expect(screen.getByText("library.csv")).toBeInTheDocument();
		await user.dblClick(importButton());

		const [upload, ...repeated] = api.uploads();
		expect(repeated).toHaveLength(0);
		expect(upload.request.params.get("is_public")).toBe("true");
		expect(importButton()).toBeDisabled();
		upload.flush({ data: { import: RUNNING } });

		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
		expect(screen.getByText(/You can close this page/)).toBeInTheDocument();
		expect(localStorage.getItem(NOTICE_KEY)).toBe("i1");
		expect(
			screen.queryByRole("button", { name: /Dismiss/ })
		).not.toBeInTheDocument();
		await waitFor(() =>
			expect(document.activeElement?.tagName).toBe(
				"APP-IMPORT-ACTIVITY-PANEL"
			)
		);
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

		const [upload] = api.uploads();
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
		fail(api.uploads()[0], 400, "LIBRARY_IMPORT_INVALID_FILE");
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"couldn't read that file"
		);
		expect(importButton()).toBeDisabled();
		expect(fileInput().value).toBe("");

		await user.upload(fileInput(), file);
		await user.click(importButton());
		api.uploads()[0].flush({ data: { import: RUNNING } });
		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
	});

	it("keeps the chosen file after reaching the daily maximum and explains it once", async () => {
		await renderPage();

		await user.upload(fileInput(), csv());
		await user.click(importButton());
		fail(api.uploads()[0], 429, "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED");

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
		fail(api.uploads()[0], 409, "LIBRARY_IMPORT_ALREADY_ACTIVE");
		await waitFor(() => api.flushLatest(RUNNING));

		expect(
			await screen.findByText("20 of 60 games checked")
		).toBeInTheDocument();
		expect(toast.info).toHaveBeenCalledTimes(1);
		expect(toast.warning).not.toHaveBeenCalled();
		expect(screen.getByText("library.csv")).toBeInTheDocument();
		expect(importButton()).toBeDisabled();
	});

	it("finishes the upload after leaving the page and recovers it on return", async () => {
		const first = await renderPage();
		await user.upload(fileInput(), csv());
		await user.click(importButton());
		first.fixture.destroy();

		const [upload] = api.uploads();
		expect(upload.cancelled).toBe(false);

		const second = TestBed.createComponent(SettingsImport);
		document.body.appendChild(second.nativeElement);
		second.detectChanges();
		api.flushLatest(null);
		second.detectChanges();
		expect(
			within(second.nativeElement).getByRole("button", {
				name: "Uploading…"
			})
		).toBeDisabled();
		upload.flush({ data: { import: RUNNING } });
		second.detectChanges();
		expect(localStorage.getItem(NOTICE_KEY)).toBe("i1");

		expect(
			within(second.nativeElement).getByText("20 of 60 games checked")
		).toBeInTheDocument();
		second.destroy();
	});

	it("shows the space left only when My Shelf has a limit", async () => {
		await renderPage(null, { shelf: { used: 12, limit: 50 } });

		expect(
			screen.getByText(/You have space for 38 games/)
		).toHaveTextContent("The rest are listed in the import's details.");
	});

	it("warns when My Shelf is already full, even over the limit", async () => {
		await renderPage(null, { shelf: { used: 60, limit: 50 } });

		expect(screen.getByText(/My Shelf is full/)).toBeInTheDocument();
		expect(screen.queryByText(/You have space/)).not.toBeInTheDocument();
	});

	describe("with a wishlist", () => {
		function pickType(name: "Library" | "Wishlist") {
			return user.click(screen.getByRole("radio", { name }));
		}

		it("uploads it as a wishlist, with its own steps and space and no visibility switch", async () => {
			await renderPage(null, {
				shelf: { used: 250, limit: 250 },
				wishlist: { used: 5, limit: 20 }
			});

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
			const [upload, ...repeated] = api.uploads();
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
			fail(api.uploads()[0], 400, "LIBRARY_IMPORT_TYPE_MISMATCH");
			expect(await screen.findByRole("alert")).toHaveTextContent(
				"Switch between Library and Wishlist"
			);

			await pickType("Wishlist");

			expect(screen.queryByRole("alert")).not.toBeInTheDocument();
			expect(screen.getByText("wishlist.csv")).toBeInTheDocument();
			await user.click(importButton());
			const [upload] = api.uploads();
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
			api.uploads()[0].flush({ data: { import: RUNNING } });
		});

		it("starts on the library even when the last import was a wishlist", async () => {
			await renderPage(
				libraryImport({ type: "wishlist", status: "failed" })
			);

			expect(
				screen.getByRole("radio", { name: "Library" })
			).toBeChecked();
		});

		it("does not change what the user already chose when the last import arrives late", async () => {
			await mountPage();
			await user.upload(fileInput(), csv());
			api.flushLatest(libraryImport({ type: "wishlist" }));
			await waitFor(() => api.flushHistory([]));

			expect(
				screen.getByRole("radio", { name: "Library" })
			).toBeChecked();
			expect(screen.getByText("library.csv")).toBeInTheDocument();
		});
	});

	describe("the upload form is always there", () => {
		it.each([
			"queued",
			"running",
			"completed",
			"failed",
			"undone"
		] as const)("with the last import %s", async status => {
			await renderPage(libraryImport({ status }));

			expect(importButton()).toBeInTheDocument();
			expect(
				screen.queryByRole("button", {
					name: /Import another file|Hide upload/
				})
			).not.toBeInTheDocument();
			expect(
				screen.queryByRole("heading", {
					name: /Import finished|Game by game|best you already own/
				})
			).not.toBeInTheDocument();
		});

		it("while the page loads", async () => {
			await mountPage();

			expect(importButton()).toBeInTheDocument();
			api.flushLatest(null);
			await waitFor(() => api.flushHistory([]));
		});

		it("and works when the page can't load, which can be retried", async () => {
			await mountPage();
			fail(http.expectOne(`${BASE}/latest`), 500);
			await waitFor(() => fail(api.history(), 500));
			await user.upload(fileInput(), csv());
			expect(importButton()).toBeEnabled();

			await user.click(
				await screen.findByRole("button", { name: "Check again" })
			);
			api.flushLatest(RUNNING);
			await waitFor(() => api.flushHistory([RUNNING]));

			expect(
				await screen.findByText("20 of 60 games checked")
			).toBeInTheDocument();
			expect(screen.getByText("library.csv")).toBeInTheDocument();
		});

		it("explains why it can't send while an import is active", async () => {
			await renderPage(RUNNING);

			await user.upload(fileInput(), csv());
			expect(importButton()).toBeDisabled();
			expect(importButton()).toHaveAccessibleDescription(
				"You can upload another file when the current import finishes."
			);
			await user.click(importButton());
			expect(api.uploads()).toHaveLength(0);
		});
	});

	describe("the result notice", () => {
		function dismissButton() {
			return screen.queryByRole("button", {
				name: "Dismiss this notice"
			});
		}

		it("links to the details and never comes back once dismissed", async () => {
			localStorage.setItem(NOTICE_KEY, "i1");
			const { fixture } = await renderPage(libraryImport());
			expect(
				screen.getByText(
					"57 games added to My Shelf. 3 games couldn't be added."
				)
			).toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: "View details" })
			).toHaveAttribute("href", "/settings/import/i1");

			await user.dblClick(dismissButton()!);

			expect(dismissButton()).not.toBeInTheDocument();
			expect(localStorage.getItem(NOTICE_KEY)).toBeNull();
			expect(document.activeElement?.tagName).toBe(
				"APP-IMPORT-UPLOAD-PANEL"
			);
			fixture.destroy();
			const again = TestBed.createComponent(SettingsImport);
			again.detectChanges();
			api.flushLatest(libraryImport());
			again.detectChanges();
			expect(
				within(again.nativeElement).queryByRole("link", {
					name: "View details"
				})
			).toBeNull();
			again.destroy();
		});

		it("tells when it stopped early", async () => {
			localStorage.setItem(NOTICE_KEY, "i1");
			await renderPage(
				libraryImport({
					type: "wishlist",
					status: "failed",
					counts: importCounts({ added: 1, pending: 59 })
				})
			);

			expect(
				screen.getByRole("heading", {
					name: "Your wishlist import stopped early"
				})
			).toBeInTheDocument();
			expect(
				screen.getByText(
					"1 game added to Want to Get before it stopped."
				)
			).toBeInTheDocument();
			expect(dismissButton()).toBeInTheDocument();
		});

		it.each([null, "", "i0", '{"id":"i1"}'])(
			"stays hidden when the saved id is %j",
			async saved => {
				if (saved !== null) localStorage.setItem(NOTICE_KEY, saved);

				await renderPage(libraryImport());

				expect(dismissButton()).not.toBeInTheDocument();
			}
		);

		it("clears itself when the import was undone", async () => {
			localStorage.setItem(NOTICE_KEY, "i1");

			await renderPage(libraryImport({ status: "undone" }));

			expect(dismissButton()).not.toBeInTheDocument();
			expect(localStorage.getItem(NOTICE_KEY)).toBeNull();
		});

		it("works with a blocked storage", async () => {
			const blocked = () => {
				throw new Error("blocked");
			};
			vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
			vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
			await renderPage(libraryImport());
			expect(dismissButton()).not.toBeInTheDocument();

			await user.upload(fileInput(), csv());
			await user.click(importButton());
			api.uploads()[0].flush({ data: { import: RUNNING } });

			expect(
				await screen.findByText("20 of 60 games checked")
			).toBeInTheDocument();
		});
	});

	describe("the history", () => {
		function rows() {
			return within(
				screen.getByRole("list", { name: "Import history" })
			).getAllByRole("link");
		}

		it("links each import with its type, date, status and games", async () => {
			await renderPage(libraryImport(), {
				imports: [
					libraryImport(),
					libraryImport({
						id: "i0",
						type: "wishlist",
						status: "undone",
						counts: importCounts({ undone: 1 })
					})
				]
			});

			const [first, second] = rows();
			expect(first).toHaveAttribute("href", "/settings/import/i1");
			expect(first).toHaveAccessibleName(
				/Library.*Dec 1, 2026 · \d{2}:\d{2}.*Finished.*57 games added/
			);
			expect(second).toHaveAttribute("href", "/settings/import/i0");
			expect(second).toHaveAccessibleName(
				/Wishlist.*Undone.*1 game removed/
			);
		});

		it("dates a retried import by when it finished, and an active one by when it was created", async () => {
			await renderPage(libraryImport(), {
				imports: [
					libraryImport({
						createdAt: "2026-10-05T12:00:00.000Z",
						completedAt: "2026-12-20T12:00:00.000Z"
					}),
					libraryImport({
						id: "i0",
						status: "queued",
						createdAt: "2026-11-10T12:00:00.000Z",
						completedAt: null
					})
				]
			});

			const [retried, active] = rows();
			expect(retried).toHaveTextContent("Dec 20, 2026");
			expect(retried).not.toHaveTextContent("Oct 5, 2026");
			expect(active).toHaveTextContent("Nov 10, 2026");
		});

		it("shows a skeleton and then a short empty state", async () => {
			const { fixture } = await mountPage();
			expect(
				screen.getByLabelText("Loading your import history")
			).toBeInTheDocument();

			api.flushLatest(null);
			await fixture.whenStable();
			api.flushHistory([]);

			expect(
				await screen.findByRole("heading", { name: "No imports yet" })
			).toBeInTheDocument();
		});

		it("offers its own retry without hiding the form", async () => {
			const { fixture } = await mountPage();
			api.flushLatest(null);
			await fixture.whenStable();
			fail(api.history(), 500);

			await user.click(
				await screen.findByRole("button", { name: "Try again" })
			);
			expect(importButton()).toBeInTheDocument();
			api.flushHistory([libraryImport()]);

			await waitFor(() => expect(rows()).toHaveLength(1));
		});

		it("keeps the last page when they change quickly", async () => {
			const { fixture } = await renderPage(libraryImport(), {
				imports: [libraryImport()],
				total: 35
			});
			const next = screen.getByRole("button", { name: "Next page" });

			await user.click(next);
			const second = api.history();
			await user.click(next);
			const third = api.history();

			expect(second.cancelled).toBe(true);
			expect(second.request.params.get("offset")).toBe("10");
			expect(third.request.params.get("offset")).toBe("20");
			expect(third.request.params.get("limit")).toBe("10");
			third.flush({
				data: { imports: [libraryImport({ id: "i21" })], total: 35 }
			});
			await fixture.whenStable();
			expect(rows()[0]).toHaveAttribute("href", "/settings/import/i21");
		});

		it("goes back to the last page that still has imports", async () => {
			const { fixture } = await renderPage(libraryImport(), {
				imports: [libraryImport()],
				total: 25
			});

			await user.click(screen.getByRole("button", { name: "Last page" }));
			api.flushHistory([], 11);
			await fixture.whenStable();

			const last = api.history();
			expect(last.request.params.get("offset")).toBe("10");
			last.flush({ data: { imports: [libraryImport()], total: 11 } });
		});

		it("goes back to the first page to show a new upload", async () => {
			const { fixture } = await renderPage(libraryImport({ id: "i0" }), {
				imports: [libraryImport({ id: "i0" })],
				total: 25
			});
			await user.click(screen.getByRole("button", { name: "Next page" }));
			api.flushHistory([libraryImport({ id: "i9" })], 25);

			await user.upload(fileInput(), csv());
			await user.click(importButton());
			api.uploads()[0].flush({ data: { import: RUNNING } });
			await fixture.whenStable();

			const refreshed = api.history();
			expect(refreshed.request.params.get("offset")).toBe("0");
			refreshed.flush({
				data: {
					imports: [RUNNING, libraryImport({ id: "i0" })],
					total: 26
				}
			});
			await fixture.whenStable();
			expect(rows()[0]).toHaveAccessibleName(/In progress/);
		});
	});

	describe("while the import runs", () => {
		beforeEach(() =>
			vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
		);

		async function tick(ms = IMPORT_POLL_INTERVAL_MS) {
			await vi.advanceTimersByTimeAsync(ms);
		}

		it("turns into a notice, unlocks the form and refreshes the history when it finishes", async () => {
			localStorage.setItem(NOTICE_KEY, "i1");
			const { fixture } = await renderPage(RUNNING);

			await tick();
			api.flushLatest({ ...RUNNING, processedRows: 41 });
			fixture.detectChanges();
			expect(
				screen.getByText("41 of 60 games checked")
			).toBeInTheDocument();
			http.expectNone(req => req.url === BASE);

			await tick();
			api.flushLatest(libraryImport());
			fixture.detectChanges();
			api.flushHistory([libraryImport()]);
			fixture.detectChanges();

			expect(
				screen.getByRole("heading", {
					name: "Your library import is ready"
				})
			).toBeInTheDocument();
			expect(
				screen.queryByText(/when the current import finishes/)
			).not.toBeInTheDocument();
			expect(
				screen.getByRole("link", { name: /Finished/ })
			).toBeInTheDocument();
			await tick(IMPORT_POLL_INTERVAL_MS * 5);
			http.expectNone(`${BASE}/latest`);
		});

		it("shows no notice when it was started on another device", async () => {
			const { fixture } = await renderPage(RUNNING);

			await tick();
			api.flushLatest(libraryImport());
			fixture.detectChanges();
			api.flushHistory([libraryImport()]);
			fixture.detectChanges();

			expect(
				screen.queryByRole("link", { name: "View details" })
			).not.toBeInTheDocument();
		});

		it("asks nothing while the tab is hidden", async () => {
			const { fixture } = await renderPage(RUNNING);

			browser.setTabHidden(true);
			fixture.detectChanges();
			await tick(IMPORT_POLL_INTERVAL_MS * 5);

			http.expectNone(`${BASE}/latest`);
		});

		it("says a refresh failed and keeps the progress", async () => {
			const { fixture } = await renderPage(RUNNING);

			await tick();
			fail(http.expectOne(`${BASE}/latest`), 500);
			fixture.detectChanges();

			expect(
				screen.getByText(/can't refresh the progress/)
			).toBeInTheDocument();
			expect(
				screen.getByText("20 of 60 games checked")
			).toBeInTheDocument();
		});
	});
});
