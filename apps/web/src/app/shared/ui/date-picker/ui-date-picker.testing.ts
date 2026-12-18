import { screen, within } from "@testing-library/angular";
import { type UserEvent } from "@testing-library/user-event";

import {
	formatDayLabel,
	formatMonthLabel,
	parseDateValue
} from "./date-picker-value";

function shownMonthLabel(grid: HTMLElement) {
	const headingId = grid.getAttribute("aria-labelledby") ?? "";
	return document.getElementById(headingId)?.textContent?.trim();
}

async function showMonthOf(user: Pick<UserEvent, "click">, target: Date) {
	const grid = await screen.findByRole("grid");
	const monthLabel = formatMonthLabel(target);
	if (shownMonthLabel(grid) === monthLabel) return;
	const panel = grid.closest<HTMLElement>("ui-calendar-panel");
	if (!panel) throw new Error("The calendar is not inside ui-calendar-panel");
	const calendar = within(panel);
	await user.click(
		calendar.getByRole("button", { name: /^Choose month and year/ })
	);
	const years = await calendar.findByRole("group", { name: "Year" });
	await user.click(
		within(years).getByRole("button", {
			name: String(target.getFullYear())
		})
	);
	await user.click(
		await calendar.findByRole("button", { name: monthLabel })
	);
	await calendar.findByRole("grid", { name: monthLabel });
}

async function clickCalendarDay(user: Pick<UserEvent, "click">, value: string) {
	const target = parseDateValue(value, "date");
	if (!target) throw new Error(`Not a calendar day: ${value}`);
	await showMonthOf(user, target);
	await user.click(
		within(screen.getByRole("grid")).getByRole("button", {
			name: new RegExp(`^${formatDayLabel(target)}`)
		})
	);
}

export async function pickCalendarRange(
	user: Pick<UserEvent, "click">,
	trigger: HTMLElement,
	start: string,
	end: string
) {
	await user.click(trigger);
	await clickCalendarDay(user, start);
	await clickCalendarDay(user, end);
}

export async function pickCalendarDate(
	user: Pick<UserEvent, "click">,
	trigger: HTMLElement,
	value: string
) {
	if (!parseDateValue(value, "date"))
		throw new Error(`Not a calendar day: ${value}`);
	await user.click(trigger);
	await clickCalendarDay(user, value);
}
