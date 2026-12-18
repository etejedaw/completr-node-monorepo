import "@testing-library/jest-dom/vitest";

import { Component, signal, viewChild } from "@angular/core";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { UiMonthYearGrid } from "./ui-month-year-grid";

const ROW_HEIGHT = 48;
const BUTTON_HEIGHT = 40;
const LIST_HEIGHT = 110;

@Component({
	imports: [UiMonthYearGrid],
	template: `<ui-month-year-grid
		[month]="month()"
		[min]="min()"
		[max]="max()"
		(yearChosen)="chooseYear($event)"
		(monthChosen)="months.push($event)"
	/>`
})
class Host {
	readonly month = signal(new Date(2026, 10, 3));
	readonly min = signal<Date | null>(null);
	readonly max = signal<Date | null>(null);
	readonly grid = viewChild.required(UiMonthYearGrid);
	readonly years: Date[] = [];
	readonly months: Date[] = [];

	chooseYear(date: Date) {
		this.years.push(date);
		this.month.set(date);
	}
}

describe("UiMonthYearGrid", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 10, 3, 10, 0));
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	async function renderGrid(
		setup: Partial<{ month: Date; min: Date; max: Date }> = {}
	) {
		const { fixture } = await render(Host);
		const host = fixture.componentInstance;
		if (setup.month) host.month.set(setup.month);
		if (setup.min) host.min.set(setup.min);
		if (setup.max) host.max.set(setup.max);
		fixture.detectChanges();
		await fixture.whenStable();
		return { host, fixture, user: userEvent.setup() };
	}

	function yearGroup() {
		return screen.getByRole("group", { name: "Year" });
	}

	function yearLabels() {
		return within(yearGroup())
			.getAllByRole("button")
			.map(button => button.textContent.trim());
	}

	function option(name: string) {
		return screen.getByRole("button", { name });
	}

	function tabStops(group: string) {
		return within(screen.getByRole("group", { name: group }))
			.getAllByRole("button")
			.filter(button => button.tabIndex === 0)
			.map(button => button.textContent.trim());
	}

	describe("years", () => {
		it("lists from 1980 to five years ahead and marks the shown year", async () => {
			await renderGrid();

			expect(yearLabels()[0]).toBe("1980");
			expect(yearLabels().at(-1)).toBe("2031");
			expect(option("2026")).toHaveAttribute("aria-pressed", "true");
			expect(option("2025")).toHaveAttribute("aria-pressed", "false");
		});

		it.each([
			[1962, "1962", "2031"],
			[2044, "1980", "2044"]
		])("extends the list to include %s", async (year, first, last) => {
			await renderGrid({ month: new Date(year, 0, 1) });

			expect(yearLabels()[0]).toBe(first);
			expect(yearLabels().at(-1)).toBe(last);
		});

		it("respects each limit on its own", async () => {
			const { host, fixture } = await renderGrid({
				min: new Date(2024, 5, 10)
			});
			expect(yearLabels()[0]).toBe("2024");
			expect(yearLabels().at(-1)).toBe("2031");

			host.min.set(null);
			host.max.set(new Date(2027, 0, 5));
			fixture.detectChanges();
			expect(yearLabels()[0]).toBe("1980");
			expect(yearLabels().at(-1)).toBe("2027");
		});

		it("keeps the shown month when a year is chosen", async () => {
			const { host, user } = await renderGrid();

			await user.click(option("2023"));

			expect(host.years).toEqual([new Date(2023, 10, 3)]);
			expect(host.months).toEqual([]);
			expect(option("2023")).toHaveAttribute("aria-pressed", "true");
		});

		it("reports a year once on a double click", async () => {
			const { host, user } = await renderGrid();

			await user.dblClick(option("2023"));
			await user.dblClick(option("2023"));

			expect(host.years).toHaveLength(1);
		});

		it("clips Feb 29 in a common year", async () => {
			const { host, user } = await renderGrid({
				month: new Date(2024, 1, 29)
			});

			await user.click(option("2023"));

			expect(host.years).toEqual([new Date(2023, 1, 28)]);
		});

		it("moves the result inside the limits", async () => {
			const { host, user } = await renderGrid({
				month: new Date(2025, 0, 2),
				min: new Date(2024, 5, 10),
				max: new Date(2026, 2, 4)
			});

			await user.click(option("2024"));
			expect(host.years.at(-1)).toEqual(new Date(2024, 5, 10));
			await user.click(option("2026"));
			expect(host.years.at(-1)).toEqual(new Date(2026, 2, 4));
		});
	});

	describe("months", () => {
		it("labels each month with its year", async () => {
			const { host, user } = await renderGrid();

			expect(option("November 2026")).toHaveAttribute(
				"aria-pressed",
				"true"
			);
			await user.click(option("January 2026"));
			expect(host.months).toEqual([new Date(2026, 0, 3)]);
		});

		it("clips the 31st to the last day of February", async () => {
			const { host, user } = await renderGrid({
				month: new Date(2026, 0, 31)
			});

			await user.click(option("February 2026"));

			expect(host.months).toEqual([new Date(2026, 1, 28)]);
		});

		it("disables only the months entirely outside the limits", async () => {
			const { host, user } = await renderGrid({
				month: new Date(2026, 5, 15),
				min: new Date(2026, 2, 31, 18, 30),
				max: new Date(2026, 8, 1)
			});

			expect(option("February 2026")).toBeDisabled();
			expect(option("March 2026")).toBeEnabled();
			expect(option("September 2026")).toBeEnabled();
			expect(option("October 2026")).toBeDisabled();
			await user.click(option("October 2026"));
			expect(host.months).toEqual([]);
			await user.click(option("March 2026"));
			expect(host.months).toEqual([new Date(2026, 2, 31)]);
		});
	});

	describe("keyboard", () => {
		it("has one tab stop per section, on the shown year and month", async () => {
			await renderGrid();

			expect(tabStops("Year")).toEqual(["2026"]);
			expect(tabStops("Month")).toEqual(["Nov"]);
		});

		it("follows the shown month when it changes from outside", async () => {
			const { host, fixture } = await renderGrid();

			host.month.set(new Date(1999, 1, 1));
			fixture.detectChanges();
			await fixture.whenStable();

			expect(tabStops("Year")).toEqual(["1999"]);
			expect(tabStops("Month")).toEqual(["Feb"]);
		});

		it("moves by one with left and right and by a row with up and down", async () => {
			const { host, user } = await renderGrid();

			option("2026").focus();
			await user.keyboard("{ArrowUp}");
			expect(option("2022")).toHaveFocus();
			await user.keyboard("{ArrowLeft}");
			expect(option("2021")).toHaveFocus();
			await user.keyboard("{ArrowDown}{ArrowRight}");
			expect(option("2026")).toHaveFocus();
			expect(host.years).toEqual([]);
			await user.keyboard("{ArrowUp}{Enter}");
			expect(host.years).toEqual([new Date(2022, 10, 3)]);
			expect(option("2022")).toHaveFocus();
		});

		it("stays put past the edges and jumps with Home and End", async () => {
			const { user } = await renderGrid();

			option("November 2026").focus();
			await user.keyboard("{ArrowDown}{ArrowDown}");
			expect(option("November 2026")).toHaveFocus();
			await user.keyboard("{End}{ArrowRight}");
			expect(option("December 2026")).toHaveFocus();
			await user.keyboard("{Home}{ArrowLeft}{ArrowUp}");
			expect(option("January 2026")).toHaveFocus();
		});

		it("skips the disabled months", async () => {
			const { user } = await renderGrid({
				month: new Date(2026, 5, 15),
				min: new Date(2026, 4, 1),
				max: new Date(2026, 6, 31)
			});

			option("June 2026").focus();
			await user.keyboard("{ArrowUp}{ArrowDown}");
			expect(option("June 2026")).toHaveFocus();
			await user.keyboard("{Home}{ArrowLeft}");
			expect(option("May 2026")).toHaveFocus();
			await user.keyboard("{End}{ArrowRight}");
			expect(option("July 2026")).toHaveFocus();
		});

		it("goes from the years to the months with a single Tab", async () => {
			const { user } = await renderGrid();

			option("2026").focus();
			await user.tab();

			expect(option("November 2026")).toHaveFocus();
		});
	});

	describe("focusShownMonth", () => {
		it("focuses the shown month without scrolling", async () => {
			const { host } = await renderGrid();
			const focus = vi.spyOn(HTMLElement.prototype, "focus");

			host.grid().focusShownMonth();

			expect(option("November 2026")).toHaveFocus();
			expect(focus).toHaveBeenCalledWith({ preventScroll: true });
		});

		it("focuses the closest allowed year when the shown one is out of range", async () => {
			const { host } = await renderGrid({
				month: new Date(2020, 3, 1),
				min: new Date(2024, 5, 10)
			});

			expect(option("April 2020")).toBeDisabled();
			expect(option("2021")).toBeDisabled();
			host.grid().focusShownMonth();

			expect(option("2024")).toHaveFocus();
		});
	});

	describe("year list scroll", () => {
		beforeEach(() => {
			vi.spyOn(
				HTMLElement.prototype,
				"offsetTop",
				"get"
			).mockImplementation(function (this: HTMLElement) {
				const position = Array.from(
					this.parentElement?.children ?? []
				).indexOf(this);
				return 4 + Math.floor(position / 4) * ROW_HEIGHT;
			});
			vi.spyOn(
				HTMLElement.prototype,
				"offsetHeight",
				"get"
			).mockReturnValue(BUTTON_HEIGHT);
			vi.spyOn(
				Element.prototype,
				"clientHeight",
				"get"
			).mockReturnValue(LIST_HEIGHT);
		});

		it("opens with the shown year in the last visible row", async () => {
			const scrollIntoView = vi.spyOn(
				Element.prototype,
				"scrollIntoView"
			);
			await renderGrid();
			const rowTop = 4 + 11 * ROW_HEIGHT;

			expect(yearGroup().scrollTop).toBe(
				rowTop + BUTTON_HEIGHT + 4 - LIST_HEIGHT
			);
			expect(scrollIntoView).not.toHaveBeenCalled();
		});

		it("does not move when the chosen year is already visible", async () => {
			const { user } = await renderGrid();
			const before = yearGroup().scrollTop;

			await user.click(option("2023"));

			expect(yearGroup().scrollTop).toBe(before);
		});

		it("brings back a year that changed outside the visible rows", async () => {
			const { host, fixture } = await renderGrid();

			host.month.set(new Date(1980, 0, 1));
			fixture.detectChanges();
			await fixture.whenStable();

			expect(yearGroup().scrollTop).toBe(0);
		});
	});
});
