import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { RateLimiterMemory } from "rate-limiter-flexible";

import { claimAiRecapRefund } from "../../src/rewind/utils/claim-ai-recap-refund.util";

function newLimiter() {
	return new RateLimiterMemory({ points: 2, duration: 60 });
}

void describe("claimAiRecapRefund", () => {
	void it("allows two refunds per owner and refuses the third", async () => {
		const limiter = newLimiter();

		const outcomes = [
			await claimAiRecapRefund(limiter, "owner-1"),
			await claimAiRecapRefund(limiter, "owner-1"),
			await claimAiRecapRefund(limiter, "owner-1"),
			await claimAiRecapRefund(limiter, "owner-1")
		];

		assert.deepEqual(outcomes, [true, true, false, false]);
	});

	void it("counts each owner on their own", async () => {
		const limiter = newLimiter();
		await claimAiRecapRefund(limiter, "owner-1");
		await claimAiRecapRefund(limiter, "owner-1");

		assert.equal(await claimAiRecapRefund(limiter, "owner-2"), true);
	});

	void it("never grants more than the cap to simultaneous claims", async () => {
		const limiter = newLimiter();

		const outcomes = await Promise.all(
			Array.from({ length: 10 }, () =>
				claimAiRecapRefund(limiter, "owner-1")
			)
		);

		assert.equal(outcomes.filter(Boolean).length, 2);
	});
});
