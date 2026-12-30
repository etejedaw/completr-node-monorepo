import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type BacklogEntry, type BacklogStatus } from "../../../../core/models";
import { FavoritesService } from "../../../../core/services/favorites";
import { PointerService } from "../../../../core/services/pointer";
import { ViewportService } from "../../../../core/services/viewport";
import { injectRowSelection } from "../../../../shared/utils/row-selection";
import { BacklogTable } from "./backlog-table";

function entry(overrides: Partial<BacklogEntry> = {}): BacklogEntry {
	return {
		id: "b1",
		status: "playing",
		isPublic: true,
		score: 90,
		duration: 20,
		ratio: 4.5,
		realDuration: 25,
		personalRatio: 3.6,
		game: { id: "g1", code: "hades", title: "Hades", isDlc: false },
		platform: { id: "p1", abbreviation: "PC" },
		...overrides
	};
}

describe("BacklogTable", () => {
	const favoriteIds = new Set<string>();
	const isMobile = signal(false);

	function render(
		entries: BacklogEntry[],
		inputs: Record<string, unknown> = {}
	) {
		const fixture = TestBed.createComponent(BacklogTable);
		fixture.componentRef.setInput("entries", entries);
		fixture.componentRef.setInput("sortBy", "title");
		fixture.componentRef.setInput("sortOrder", "asc");
		for (const [name, value] of Object.entries(inputs)) {
			fixture.componentRef.setInput(name, value);
		}
		fixture.detectChanges();
		const element = fixture.nativeElement as HTMLElement;
		const instance = fixture.componentInstance;
		const events = {
			sort: vi.fn(),
			open: vi.fn(),
			statusChange: vi.fn(),
			rate: vi.fn(),
			favorite: vi.fn(),
			queue: vi.fn()
		};
		instance.sortChange.subscribe(events.sort);
		instance.entryOpen.subscribe(events.open);
		instance.statusChange.subscribe(events.statusChange);
		instance.quickRate.subscribe(events.rate);
		instance.favoriteToggle.subscribe(events.favorite);
		instance.queueToggle.subscribe(events.queue);
		return { fixture, element, events };
	}

	function headers(element: HTMLElement) {
		return Array.from(element.querySelectorAll("thead th"));
	}

	function header(element: HTMLElement, label: string) {
		return headers(element).find(th =>
			th.textContent?.trim().startsWith(label)
		) as HTMLElement;
	}

	function cells(element: HTMLElement) {
		return Array.from(element.querySelectorAll("tbody tr td"));
	}

	beforeEach(() => {
		favoriteIds.clear();
		isMobile.set(false);
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
		TestBed.configureTestingModule({
			imports: [BacklogTable],
			providers: [
				provideRouter([]),
				{ provide: ViewportService, useValue: { isMobile } },
				{
					provide: PointerService,
					useValue: { isCoarse: signal(false) }
				},
				{
					provide: FavoritesService,
					useValue: {
						isFavorite: (id: string) => favoriteIds.has(id)
					}
				}
			]
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe("columns and sorting", () => {
		it("renders the sortable columns plus favorite and queue columns", () => {
			const { element } = render([], { sortBy: "none" });

			expect(headers(element).map(th => th.textContent?.trim())).toEqual([
				"Title",
				"Platform",
				"Score",
				"Duration",
				"Ratio",
				"Real",
				"Your run",
				"Rating",
				"Finished",
				"Status",
				"Tags",
				"Favorite",
				"Up Next"
			]);
		});

		it("drops the favorite and queue columns when readonly", () => {
			const { element } = render([], { readonly: true });

			expect(headers(element)).toHaveLength(11);
		});

		it("marks only the active column with aria-sort and an arrow", () => {
			const { element } = render([], {
				sortBy: "ratio",
				sortOrder: "desc"
			});

			expect(header(element, "Ratio").getAttribute("aria-sort")).toBe(
				"descending"
			);
			expect(header(element, "Ratio").textContent).toContain(
				"arrow_downward"
			);
			expect(header(element, "Title").getAttribute("aria-sort")).toBe(
				"none"
			);
		});

		it("reports ascending order", () => {
			const { element } = render([], {
				sortBy: "score",
				sortOrder: "asc"
			});

			expect(header(element, "Score").getAttribute("aria-sort")).toBe(
				"ascending"
			);
			expect(header(element, "Score").textContent).toContain(
				"arrow_upward"
			);
		});

		it("leaves the platform column unsortable", () => {
			const { element, events } = render([]);

			header(element, "Platform").click();

			expect(events.sort).not.toHaveBeenCalled();
			expect(header(element, "Platform").hasAttribute("aria-sort")).toBe(
				false
			);
		});

		it("emits the sort key on click, Enter and Space", () => {
			const { element, events } = render([]);
			const duration = header(element, "Duration");

			duration.click();
			duration.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Enter", cancelable: true })
			);
			const space = new KeyboardEvent("keydown", {
				key: " ",
				cancelable: true
			});
			duration.dispatchEvent(space);

			expect(events.sort).toHaveBeenCalledTimes(3);
			expect(events.sort).toHaveBeenCalledWith("duration");
		});

		it("explains the personal ratio column with a tooltip", () => {
			const { element } = render([]);

			expect(header(element, "Your run").title).toBe(
				"Score per hour you actually played"
			);
		});
	});

	describe("row content", () => {
		it("shows the metrics of an entry", () => {
			const { element } = render([entry()]);

			const text = cells(element).map(td => td.textContent?.trim());
			expect(text).toContain("PC");
			expect(text).toContain("90");
			expect(text).toContain("20h");
			expect(text).toContain("4.5");
			expect(text).toContain("25h");
			expect(text).toContain("3.6");
		});

		it("shows placeholders for missing metrics", () => {
			const { element } = render([
				entry({
					score: undefined,
					duration: undefined,
					ratio: undefined,
					realDuration: undefined,
					personalRatio: undefined,
					finishedAt: undefined
				})
			]);

			const text = cells(element).map(td => td.textContent?.trim());
			expect(text.filter(t => t === "-")).toHaveLength(5);
			expect(text).toContain("—");
		});

		it("shows the tags of an entry in their own column, not under the title", () => {
			const { element } = render([
				entry({ moodTags: ["relaxing", "co-op"] })
			]);

			const columnIndex = headers(element).findIndex(
				th => th.textContent?.trim() === "Tags"
			);
			const tagsCell = element.querySelectorAll("tbody tr td")[
				columnIndex
			] as HTMLElement;
			expect(
				Array.from(tagsCell.querySelectorAll("span")).map(chip =>
					chip.textContent?.trim()
				)
			).toEqual(["relaxing", "co-op"]);
			const titleCell = cells(element)[0] as HTMLElement;
			expect(titleCell).not.toHaveTextContent("relaxing");
		});

		it("shows a dash in the tags column of an untagged entry", () => {
			const { element } = render([entry({ moodTags: [] })], {
				readonly: true
			});

			const columnIndex = headers(element).findIndex(
				th => th.textContent?.trim() === "Tags"
			);
			expect(cells(element)[columnIndex].textContent?.trim()).toBe("—");
		});

		it("formats the finished date", () => {
			const { element } = render([
				entry({ finishedAt: "2026-03-05T12:00:00Z" })
			]);

			expect(
				cells(element).some(
					td => td.textContent?.trim() === "2026-03-05"
				)
			).toBe(true);
		});

		it("shows the platinum trophy on the same line as the title", () => {
			const { element } = render([
				entry({
					platinum: {
						id: "pl1",
						backlogId: "b1",
						platformId: "p1",
						platinumedAt: "2026-03-12"
					}
				})
			]);

			const title = element.querySelector('a[href="/games/hades"]');
			const trophy = element.querySelector(
				'[role="img"][aria-label="Platinumed in this run on Mar 12, 2026"]'
			);
			expect(trophy).not.toBeNull();
			expect(title?.parentElement?.contains(trophy!)).toBe(true);
		});

		it("shows the compilation the game belongs to", () => {
			const { element } = render([
				entry({
					compilationGame: {
						id: "c1",
						code: "c",
						title: "Collection"
					}
				})
			]);

			expect(element.textContent).toContain("Collection");
		});

		it.each<[BacklogStatus, boolean]>([
			["playing", true],
			["endless", true],
			["not_started", true],
			["completed", false],
			["abandoned", false]
		])("shows the latest progress note for %s: %s", (status, visible) => {
			const { element } = render([
				entry({
					status,
					latestProgress: { note: "At the boss", createdAt: "" }
				})
			]);

			expect(element.textContent?.includes("At the boss")).toBe(visible);
		});

		it("shows three co-op avatars and a counter for the rest", () => {
			const members = Array.from({ length: 5 }, (_, i) => ({
				userId: `u${i}`,
				username: `user${i}`,
				name: `User ${i}`,
				avatarUrl: null,
				backlogId: `b${i}`
			}));

			const { element } = render([entry({ coopMembers: members })]);

			expect(element.querySelectorAll("ui-avatar")).toHaveLength(3);
			expect(element.textContent).toContain("+2");
		});
	});

	describe("opening entries", () => {
		it("emits entryOpen with the entry when a row is clicked", () => {
			const row = entry();
			const { element, events } = render([row]);

			(element.querySelector("tbody tr") as HTMLElement).click();

			expect(events.open).toHaveBeenCalledTimes(1);
			expect(events.open.mock.calls[0][0].entry).toBe(row);
		});

		it("does not open entries when readonly", () => {
			const { element, events } = render([entry()], { readonly: true });

			(element.querySelector("tbody tr") as HTMLElement).click();

			expect(events.open).not.toHaveBeenCalled();
		});
	});

	describe("status", () => {
		function statusButton(element: HTMLElement) {
			return element.querySelector(
				"app-backlog-status-picker button"
			) as HTMLButtonElement | null;
		}

		function renderLive(
			entries: BacklogEntry[],
			inputs: Record<string, unknown> = {}
		) {
			const view = render(entries, inputs);
			view.fixture.autoDetectChanges();
			return view;
		}

		function trigger(title = "Hades", status = "Playing") {
			return screen.getByRole("button", {
				name: `Status of ${title}: ${status}`
			});
		}

		afterEach(() => {
			document.body.innerHTML = "";
		});

		it.each<[BacklogStatus, boolean]>([
			["not_started", true],
			["playing", true],
			["endless", true],
			["completed", false],
			["abandoned", false]
		])("%s status is changeable: %s", (status, changeable) => {
			const { element } = render([entry({ status })]);

			expect(statusButton(element) !== null).toBe(changeable);
			expect(
				element.querySelector("app-backlog-status-badge")
			).not.toBeNull();
		});

		it("shows a static badge when readonly", () => {
			const { element } = render([entry()], { readonly: true });

			expect(statusButton(element)).toBeNull();
			expect(element.textContent).toContain("Playing");
		});

		it("disables the picker while the status is updating", () => {
			const { element } = render([entry()], {
				updatingStatusIds: new Set(["b1"])
			});

			expect(statusButton(element)!.disabled).toBe(true);
		});

		it("lists every status in a menu and emits the chosen one with its entry, without opening the row", async () => {
			const user = userEvent.setup();
			const row = entry();
			const { events } = renderLive([row]);

			await user.click(trigger());
			const menu = await screen.findByRole("menu", {
				name: "Change status"
			});
			expect(within(menu).getAllByRole("menuitemradio")).toHaveLength(5);
			await user.click(
				within(menu).getByRole("menuitemradio", { name: /Completed/ })
			);

			expect(events.statusChange).toHaveBeenCalledExactlyOnceWith({
				entry: row,
				status: "completed"
			});
			expect(events.open).not.toHaveBeenCalled();
		});

		it("emits for the row whose picker was used", async () => {
			const user = userEvent.setup();
			const second = entry({
				id: "b2",
				status: "not_started",
				game: {
					id: "g2",
					code: "celeste",
					title: "Celeste",
					isDlc: false
				}
			});
			const { events } = renderLive([entry(), second]);

			await user.click(trigger("Celeste", "Not Started"));
			await user.click(
				within(await screen.findByRole("menu")).getByRole(
					"menuitemradio",
					{ name: /Endless/ }
				)
			);

			expect(events.statusChange).toHaveBeenCalledExactlyOnceWith({
				entry: second,
				status: "endless"
			});
		});

		it("does not emit when the current status is picked again", async () => {
			const user = userEvent.setup();
			const { events } = renderLive([entry()]);

			await user.click(trigger());
			await user.click(
				within(await screen.findByRole("menu")).getByRole(
					"menuitemradio",
					{ name: /Playing/ }
				)
			);

			expect(events.statusChange).not.toHaveBeenCalled();
		});

		it("survives a double click on the badge and still lets the user choose", async () => {
			const user = userEvent.setup();
			const { events } = renderLive([entry()]);

			await user.dblClick(trigger());
			if (!screen.queryByRole("menu")) await user.click(trigger());
			await user.dblClick(
				within(await screen.findByRole("menu")).getByRole(
					"menuitemradio",
					{ name: /Abandoned/ }
				)
			);

			expect(events.statusChange).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ status: "abandoned" })
			);
			expect(events.open).not.toHaveBeenCalled();
		});

		it("closes with Escape, returns the focus to the badge and emits nothing", async () => {
			const user = userEvent.setup();
			const { events } = renderLive([entry()]);

			await user.click(trigger());
			await screen.findByRole("menu");
			await user.keyboard("{Escape}");

			await waitFor(() =>
				expect(screen.queryByRole("menu")).not.toBeInTheDocument()
			);
			await waitFor(() => expect(trigger()).toHaveFocus());
			expect(events.statusChange).not.toHaveBeenCalled();
			expect(events.open).not.toHaveBeenCalled();
		});

		it("chooses with the keyboard", async () => {
			const user = userEvent.setup();
			const { events } = renderLive([entry()]);

			trigger().focus();
			await user.keyboard("{Enter}");
			await screen.findByRole("menu");
			await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

			expect(events.statusChange).toHaveBeenCalledTimes(1);
			expect(events.open).not.toHaveBeenCalled();
		});

		it("opens a sheet on mobile and emits the tapped status", async () => {
			isMobile.set(true);
			const user = userEvent.setup();
			const row = entry();
			const { events } = renderLive([row]);

			await user.click(trigger());
			const sheet = await screen.findByRole("dialog", {
				name: "Change status"
			});
			await user.click(
				within(sheet).getByRole("button", { name: /Endless/ })
			);

			expect(events.statusChange).toHaveBeenCalledExactlyOnceWith({
				entry: row,
				status: "endless"
			});
			expect(events.open).not.toHaveBeenCalled();
		});

		it("ignores a choice once the status starts saving with the sheet open", async () => {
			isMobile.set(true);
			const user = userEvent.setup();
			const { fixture, events } = renderLive([entry()]);

			await user.click(trigger());
			const sheet = await screen.findByRole("dialog");
			fixture.componentRef.setInput("updatingStatusIds", new Set(["b1"]));
			await user.click(
				within(sheet).getByRole("button", { name: /Completed/ })
			);

			expect(events.statusChange).not.toHaveBeenCalled();
		});
	});

	describe("quick rating", () => {
		function stars(element: HTMLElement) {
			return element.querySelector("app-star-rating") as HTMLElement;
		}

		it("is allowed for a started entry without rating", () => {
			const row = entry();
			const { element, events } = render([row]);

			stars(element).querySelectorAll("button")[1].click();

			expect(events.rate).toHaveBeenCalledWith({ entry: row, rating: 1 });
		});

		it("is not allowed for an entry that has not started", () => {
			const { element } = render([entry({ status: "not_started" })]);

			expect(stars(element).querySelector("button")).toBeNull();
		});

		it("is not allowed once the entry has a rating", () => {
			const { element } = render([entry({ userRating: 4 })]);

			expect(stars(element).querySelector("button")).toBeNull();
		});

		it("is not allowed when readonly", () => {
			const { element } = render([entry()], { readonly: true });

			expect(stars(element).querySelector("button")).toBeNull();
		});
	});

	describe("favorite and queue toggles", () => {
		function rowButton(element: HTMLElement, label: RegExp) {
			return Array.from(
				element.querySelectorAll<HTMLButtonElement>("tbody button")
			).find(b => label.test(b.getAttribute("aria-label") ?? ""))!;
		}

		it("reflects whether the game is a favorite", () => {
			favoriteIds.add("g1");
			const { element } = render([entry()]);

			expect(rowButton(element, /favorites/).title).toBe(
				"Remove from favorites"
			);
		});

		it("offers adding to favorites for a non favorite and emits the game id", () => {
			const { element, events } = render([entry()]);

			const button = rowButton(element, /favorites/);
			button.click();

			expect(button.title).toBe("Add to favorites");
			expect(events.favorite.mock.calls[0][0].gameId).toBe("g1");
		});

		it("reflects queue membership and emits the entry without opening the row", () => {
			const row = entry();
			const { element, events } = render([row], {
				queuedBacklogIds: new Set(["b1"])
			});

			const button = rowButton(element, /Queue/);
			expect(button.title).toBe("Remove from Queue");
			button.click();

			expect(events.queue).toHaveBeenCalledWith(row);
			expect(events.open).not.toHaveBeenCalled();
		});

		it("offers adding to the queue when the entry is not queued", () => {
			const { element } = render([entry()]);

			expect(rowButton(element, /Queue/).title).toBe("Add to Queue");
		});
	});
	describe("selection", () => {
		const rows = [
			entry({ id: "b1" }),
			entry({
				id: "b2",
				game: {
					id: "g2",
					code: "celeste",
					title: "Celeste",
					isDlc: false
				}
			}),
			entry({
				id: "b3",
				game: {
					id: "g3",
					code: "inside",
					title: "Inside",
					isDlc: false
				}
			})
		];

		function renderSelectable(readonly = false) {
			const source = signal(rows);
			const selection = injectRowSelection(source, row => row.id);
			const result = render(rows, { selection, readonly });
			return { ...result, selection };
		}

		function checkbox(name: string) {
			return screen.getByRole("checkbox", { name });
		}

		it("adds a leading checkbox column only when a selection is given", () => {
			const { element } = renderSelectable();
			expect(headers(element)).toHaveLength(14);
			expect(
				checkbox("Select all runs on this page")
			).toBeInTheDocument();
			expect(checkbox("Select Celeste")).toBeInTheDocument();
		});

		it("hides the selection in readonly mode", () => {
			renderSelectable(true);
			expect(screen.queryAllByRole("checkbox")).toEqual([]);
		});

		it("selects with the checkbox without opening the row and marks it selected", async () => {
			const user = userEvent.setup();
			const { fixture, element, events, selection } = renderSelectable();
			await user.click(checkbox("Select Celeste"));
			fixture.detectChanges();

			expect(events.open).not.toHaveBeenCalled();
			expect([...selection.selectedIds()]).toEqual(["b2"]);
			expect(checkbox("Select Celeste")).toHaveAttribute(
				"aria-checked",
				"true"
			);
			const [, celesteRow] = Array.from(
				element.querySelectorAll("tbody tr")
			);
			expect(celesteRow).toHaveAttribute("aria-selected", "true");
			expect(checkbox("Select all runs on this page")).toHaveAttribute(
				"aria-checked",
				"mixed"
			);
		});

		it("toggles from anywhere in the checkbox cell and with Space", async () => {
			const user = userEvent.setup();
			const { fixture, events, selection } = renderSelectable();
			(checkbox("Select Hades").closest("td") as HTMLElement).click();
			fixture.detectChanges();
			expect(selection.isSelected("b1")).toBe(true);

			checkbox("Select Inside").focus();
			await user.keyboard(" ");
			fixture.detectChanges();
			expect(selection.isSelected("b3")).toBe(true);
			expect(events.open).not.toHaveBeenCalled();
		});

		it("selects a range with Shift and the whole page from the header", async () => {
			const user = userEvent.setup();
			const { fixture, selection } = renderSelectable();
			await user.click(checkbox("Select Hades"));
			await user.keyboard("{Shift>}");
			await user.click(checkbox("Select Inside"));
			await user.keyboard("{/Shift}");
			fixture.detectChanges();
			expect(selection.count()).toBe(3);
			expect(checkbox("Select all runs on this page")).toHaveAttribute(
				"aria-checked",
				"true"
			);

			await user.click(checkbox("Select all runs on this page"));
			fixture.detectChanges();
			expect(selection.count()).toBe(0);
			await user.click(checkbox("Select all runs on this page"));
			fixture.detectChanges();
			expect(selection.count()).toBe(3);
		});

		it("still opens the row when clicking outside the checkbox", () => {
			const { element, events } = renderSelectable();
			(
				element.querySelector("tbody tr td:nth-child(3)") as HTMLElement
			).click();
			expect(events.open).toHaveBeenCalledTimes(1);
		});
	});

	describe("private runs", () => {
		const lockSelector = "[aria-label='Private run: only you can see it']";

		it("shows a lock next to the title of a private run only", () => {
			const { element } = render([
				entry({ id: "b1", isPublic: false }),
				entry({ id: "b2", isPublic: true })
			]);
			const rows = element.querySelectorAll("tbody tr");

			expect(rows[0].querySelector(lockSelector)).not.toBeNull();
			expect(rows[1].querySelector(lockSelector)).toBeNull();
		});

		it("never shows the lock in the readonly table", () => {
			const { element } = render([entry({ isPublic: false })], {
				readonly: true
			});

			expect(element.querySelector(lockSelector)).toBeNull();
		});
	});

	it("labels a compilation summary and leaves out its queue action", () => {
		const { element } = render([
			entry({
				status: "completed",
				isCompilationSummary: true,
				compilationPartsCount: 3
			})
		]);

		expect(element.textContent).toContain("Compilation · 3 games");
		expect(
			element.querySelector('button[aria-label="Add to Queue"]')
		).toBeNull();
		expect(
			element.querySelector('button[aria-label="Add to favorites"]')
		).not.toBeNull();
	});
});
