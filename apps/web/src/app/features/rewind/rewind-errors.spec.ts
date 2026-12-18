import {
	rewindGenerateError,
	rewindGenerateFailure,
	rewindLoadError
} from "./rewind-errors";

function failure(status: number, type?: string) {
	return { status, error: type ? { type } : null };
}

describe("rewindLoadError", () => {
	it("tells a missing player from a missing Rewind", () => {
		expect(rewindLoadError(failure(404, "USER_NOT_FOUND"))).toBe(
			"user_not_found"
		);
		expect(rewindLoadError(failure(404, "REWIND_NOT_FOUND"))).toBe(
			"not_found"
		);
		expect(rewindLoadError(failure(404))).toBe("not_found");
	});

	it("maps a private profile and any other status", () => {
		expect(rewindLoadError(failure(403, "USER_PRIVATE"))).toBe("private");
		expect(rewindLoadError(failure(500))).toBe("failed");
		expect(rewindLoadError(failure(0))).toBe("failed");
	});

	it("reports nothing without an error and survives garbage", () => {
		expect(rewindLoadError(undefined)).toBeNull();
		expect(rewindLoadError(null)).toBeNull();
		expect(rewindLoadError("boom")).toBe("failed");
		expect(rewindLoadError({ status: "404" })).toBe("failed");
	});
});

describe("rewindGenerateError", () => {
	it.each([
		[0, undefined, "network"],
		[409, "REWIND_REGENERATION_LIMIT", "limit"],
		[409, "REWIND_PERIOD_CLOSED", "period_closed"],
		[409, "SOMETHING_ELSE", "conflict"],
		[409, undefined, "conflict"],
		[403, "REWIND_YEAR_REQUIRES_PREMIUM", "year_requires_premium"],
		[403, "USER_PRIVATE", "failed"],
		[402, undefined, "premium_required"],
		[404, undefined, "not_found"],
		[422, undefined, "invalid"],
		[429, undefined, "rate_limited"],
		[429, "REWIND_AI_RECAP_DAILY_LIMIT", "daily_limit"],
		[429, "SOMETHING_ELSE", "rate_limited"],
		[500, undefined, "failed"],
		[503, "COMMON_SOURCE_UNAVAILABLE", "failed"]
	] as const)("maps %s %s to %s", (status, type, expected) => {
		expect(rewindGenerateError(failure(status, type))).toBe(expected);
	});

	it("falls back to failed for input that is not an HTTP error", () => {
		expect(rewindGenerateError(undefined)).toBe("failed");
		expect(rewindGenerateError(null)).toBe("failed");
		expect(rewindGenerateError("boom")).toBe("failed");
		expect(rewindGenerateError({ status: 409, error: "text" })).toBe(
			"conflict"
		);
	});
});

describe("rewindGenerateFailure", () => {
	const retryAt = "2026-12-18T13:38:00.000Z";

	function dailyLimit(value: unknown) {
		return {
			status: 429,
			error: { type: "REWIND_AI_RECAP_DAILY_LIMIT", retryAt: value }
		};
	}

	it("carries a valid retryAt as a Date on the daily limit", () => {
		expect(rewindGenerateFailure(dailyLimit(retryAt))).toEqual({
			kind: "daily_limit",
			retryAt: new Date(retryAt)
		});
	});

	it("accepts an offset and a whole-minute timestamp", () => {
		expect(
			rewindGenerateFailure(dailyLimit("2026-12-18T10:38:00-03:00"))
				.retryAt
		).toEqual(new Date(retryAt));
		expect(
			rewindGenerateFailure(dailyLimit("2026-12-18T13:38Z")).retryAt
		).toEqual(new Date(retryAt));
	});

	it.each([
		undefined,
		null,
		"",
		"soon",
		"2026",
		"2026-12-18",
		"2026-13-45T99:99:00Z",
		1766063880000,
		{ at: retryAt },
		[retryAt],
		true
	])("drops an invalid retryAt (%j)", value => {
		expect(rewindGenerateFailure(dailyLimit(value))).toEqual({
			kind: "daily_limit",
			retryAt: null
		});
	});

	it("never carries retryAt on any other error", () => {
		const body = { type: "SOMETHING_ELSE", retryAt };
		expect(rewindGenerateFailure({ status: 429, error: body })).toEqual({
			kind: "rate_limited",
			retryAt: null
		});
		expect(rewindGenerateFailure({ status: 500, error: body })).toEqual({
			kind: "failed",
			retryAt: null
		});
	});

	it("survives garbage that is not an HTTP error", () => {
		expect(rewindGenerateFailure(undefined)).toEqual({
			kind: "failed",
			retryAt: null
		});
		expect(rewindGenerateFailure({ status: 429, error: "text" })).toEqual({
			kind: "rate_limited",
			retryAt: null
		});
	});
});
