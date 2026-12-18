import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { ViewportService } from "../../../core/services/viewport";
import { MonthYearPicker } from "./month-year-picker";

describe("MonthYearPicker", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 10, 3, 10, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	async function setup(
		month: Date,
		minYear: number | null,
		maxYear: number | null,
		mobile = false
	) {
		const chosenMonths: Date[] = [];
		const { fixture } = await render(MonthYearPicker, {
			inputs: { month, minYear, maxYear },
			on: { monthChosen: date => chosenMonths.push(date) },
			providers: [
				{
					provide: ViewportService,
					useValue: { isMobile: signal(mobile).asReadonly() }
				}
			]
		});
		const user = userEvent.setup();
		return {
			user,
			chosenMonths,
			open: async () => {
				await user.click(trigger());
				await fixture.whenStable();
			}
		};
	}

	function trigger() {
		return screen.getByRole("button", { name: /^Choose month and year/ });
	}

	function yearLabels() {
		return within(screen.getByRole("group", { name: "Year" }))
			.getAllByRole("button")
			.map(button => button.textContent.trim());
	}

	function option(name: string) {
		return screen.getByRole("button", { name });
	}

	it("lists every year between the given bounds", async () => {
		const { open } = await setup(new Date(2024, 4, 10), 2022, 2026);
		await open();

		expect(yearLabels()).toEqual(["2022", "2023", "2024", "2025", "2026"]);
	});

	it("lists from four years ago to next year by default", async () => {
		const { open } = await setup(new Date(2026, 4, 10), null, null);
		await open();

		expect(yearLabels()).toEqual([
			"2022",
			"2023",
			"2024",
			"2025",
			"2026",
			"2027"
		]);
	});

	it("extends the range to include the year being shown", async () => {
		const { open } = await setup(new Date(2018, 0, 1), 2022, 2026);
		await open();

		expect(yearLabels()[0]).toBe("2018");
		expect(option("2019")).toBeEnabled();
		expect(option("December 2018")).toBeEnabled();
	});

	it("keeps the shown month and stays open when a year is chosen", async () => {
		const { open, user, chosenMonths } = await setup(
			new Date(2024, 4, 10),
			2020,
			2026
		);
		await open();
		await user.click(option("2021"));

		expect(chosenMonths).toEqual([new Date(2021, 4, 10)]);
		expect(screen.getByRole("group", { name: "Year" })).toBeInTheDocument();
	});

	it("clamps the day when the target month is shorter and closes", async () => {
		const { open, user, chosenMonths } = await setup(
			new Date(2024, 0, 31),
			2020,
			2026
		);
		await open();
		await user.click(option("February 2024"));

		expect(chosenMonths).toEqual([new Date(2024, 1, 29)]);
		await waitFor(() =>
			expect(screen.queryByRole("group", { name: "Year" })).toBeNull()
		);
	});

	it("ignores choosing the year already shown", async () => {
		const { open, user, chosenMonths } = await setup(
			new Date(2024, 4, 10),
			2020,
			2026
		);
		await open();
		await user.dblClick(option("2024"));

		expect(chosenMonths).toEqual([]);
	});

	it("renders the trigger with the shown month and year", async () => {
		await setup(new Date(2024, 4, 10), 2020, 2026);

		expect(trigger()).toHaveTextContent("May 2024");
	});

	it("opens in a sheet on mobile and closes it when a month is chosen", async () => {
		const { open, user, chosenMonths } = await setup(
			new Date(2024, 4, 10),
			2020,
			2026,
			true
		);
		await open();
		const sheet = screen.getByRole("dialog", { name: "Go to month" });
		await user.click(
			within(sheet).getByRole("button", { name: "August 2024" })
		);

		expect(chosenMonths).toEqual([new Date(2024, 7, 10)]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
