import { formatDate } from "@angular/common";

const TIME_FORMAT = "HH:mm";
const NEXT_DAY_OFFSET = 1;

function calendarDayIndex(date: Date): number {
	return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function daysBetween(from: Date, to: Date): number {
	const millisecondsPerDay = 24 * 60 * 60 * 1000;
	return Math.round(
		(calendarDayIndex(to) - calendarDayIndex(from)) / millisecondsPerDay
	);
}

function roundUpToMinute(date: Date): Date {
	const millisecondsPerMinute = 60 * 1000;
	return new Date(
		Math.ceil(date.getTime() / millisecondsPerMinute) *
			millisecondsPerMinute
	);
}

export function rewindRetryPhrase(
	retryAt: Date | null,
	now: Date,
	locale: string
): string {
	if (retryAt === null) return "later";
	if (retryAt.getTime() <= now.getTime()) return "now";
	const shownAt = roundUpToMinute(retryAt);
	const time = formatDate(shownAt, TIME_FORMAT, locale);
	const days = daysBetween(now, shownAt);
	if (days === 0) return `today at ${time}`;
	if (days === NEXT_DAY_OFFSET) return `tomorrow at ${time}`;
	return "later";
}

export function aiRecapLimitMessage(
	retryAt: Date | null,
	now: Date,
	locale: string
): string {
	return `You've reached the AI recap limit. Try again ${rewindRetryPhrase(retryAt, now, locale)}.`;
}
