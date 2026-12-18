import { rewindRetryPhrase } from "./rewind-retry";

const LOCALE = "en-US";

describe("rewindRetryPhrase", () => {
	const now = new Date(2026, 11, 18, 10, 0);

	it("says later without a retryAt", () => {
		expect(rewindRetryPhrase(null, now, LOCALE)).toBe("later");
	});

	it("says now when retryAt is in the past or exactly now", () => {
		expect(rewindRetryPhrase(new Date(2026, 11, 18, 9, 59), now, LOCALE)).toBe(
			"now"
		);
		expect(rewindRetryPhrase(new Date(now), now, LOCALE)).toBe("now");
	});

	it("says today at the local time", () => {
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 13, 38), now, LOCALE)
		).toBe("today at 13:38");
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 23, 59), now, LOCALE)
		).toBe("today at 23:59");
	});

	it("says tomorrow once the calendar day changes", () => {
		expect(
			rewindRetryPhrase(new Date(2026, 11, 19, 0, 0), now, LOCALE)
		).toBe("tomorrow at 00:00");
		expect(
			rewindRetryPhrase(new Date(2026, 11, 19, 9, 5), now, LOCALE)
		).toBe("tomorrow at 09:05");
	});

	it("compares calendar days across month and year ends", () => {
		const newYearsEve = new Date(2026, 11, 31, 23, 30);
		expect(
			rewindRetryPhrase(new Date(2027, 0, 1, 23, 29), newYearsEve, LOCALE)
		).toBe("tomorrow at 23:29");
		const lastDayOfFebruary = new Date(2028, 1, 29, 12, 0);
		expect(
			rewindRetryPhrase(new Date(2028, 2, 1, 8, 0), lastDayOfFebruary, LOCALE)
		).toBe("tomorrow at 08:00");
	});

	it("says later for a release two calendar days away", () => {
		expect(
			rewindRetryPhrase(new Date(2026, 11, 20, 10, 0), now, LOCALE)
		).toBe("later");
	});

	it("rounds seconds up to the next minute so retrying then is accepted", () => {
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 13, 38, 53), now, LOCALE)
		).toBe("today at 13:39");
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 13, 38, 0, 1), now, LOCALE)
		).toBe("today at 13:39");
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 13, 38, 0, 0), now, LOCALE)
		).toBe("today at 13:38");
	});

	it("computes the day from the rounded time", () => {
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 23, 59, 30), now, LOCALE)
		).toBe("tomorrow at 00:00");
		expect(
			rewindRetryPhrase(
				new Date(2026, 11, 31, 23, 59, 30),
				new Date(2026, 11, 31, 10, 0),
				LOCALE
			)
		).toBe("tomorrow at 00:00");
	});

	it("says now only when the real retryAt has passed, even within the same minute", () => {
		const midMinute = new Date(2026, 11, 18, 10, 0, 30);
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 10, 0, 29), midMinute, LOCALE)
		).toBe("now");
		expect(
			rewindRetryPhrase(new Date(2026, 11, 18, 10, 0, 31), midMinute, LOCALE)
		).toBe("today at 10:01");
	});
});
