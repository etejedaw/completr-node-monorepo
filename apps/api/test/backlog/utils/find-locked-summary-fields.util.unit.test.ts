import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { findLockedSummaryFields } from "../../../src/backlog/utils/find-locked-summary-fields.util";

void describe("findLockedSummaryFields", () => {
	void it("allows rating, notes and visibility, also when cleared", () => {
		assert.deepEqual(
			findLockedSummaryFields({
				userRating: null,
				notes: null,
				isPublic: false
			}),
			[]
		);
	});

	void it("lists every other field that was sent, null included", () => {
		assert.deepEqual(
			findLockedSummaryFields({
				notes: "ok",
				status: "playing",
				realDuration: null,
				finishedAt: undefined
			}),
			["status", "realDuration"]
		);
	});
});
