import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { RateLimiterMemory } from "rate-limiter-flexible";

import { refundAiRecapDailyQuota } from "../../src/rewind/utils/refund-ai-recap-daily-quota.util";

const KEY = "user:owner-1";
const MINUTE_MS = 60_000;

function newLimiter(points = 2) {
	return new RateLimiterMemory({ points, duration: 60 });
}

function inOneMinute() {
	return new Date(Date.now() + MINUTE_MS);
}

async function consumedPointsOf(limiter: RateLimiterMemory) {
	return (await limiter.get(KEY))?.consumedPoints ?? null;
}

void describe("refundAiRecapDailyQuota", () => {
	void it("gives back the point of a window that is still live", async () => {
		const limiter = newLimiter();
		await limiter.consume(KEY);
		await limiter.consume(KEY);

		const refunded = await refundAiRecapDailyQuota(
			limiter,
			"owner-1",
			inOneMinute()
		);

		assert.equal(refunded, true);
		assert.equal(await consumedPointsOf(limiter), 1);
	});

	void it("does nothing when no point was consumed", async () => {
		const limiter = newLimiter();

		const refunded = await refundAiRecapDailyQuota(
			limiter,
			"owner-1",
			null
		);

		assert.equal(refunded, false);
		assert.equal(await consumedPointsOf(limiter), null);
	});

	void it("never leaves negative points when the window no longer exists", async () => {
		const limiter = newLimiter();

		const refunded = await refundAiRecapDailyQuota(
			limiter,
			"owner-1",
			inOneMinute()
		);

		assert.equal(refunded, false);
		assert.equal(await consumedPointsOf(limiter), null);
		await limiter.consume(KEY);
		await limiter.consume(KEY);
		await assert.rejects(limiter.consume(KEY));
	});

	void it("does not touch a newer window when the one that was consumed already ended", async () => {
		const limiter = newLimiter();
		await limiter.consume(KEY);

		const refunded = await refundAiRecapDailyQuota(
			limiter,
			"owner-1",
			new Date(Date.now() - 1)
		);

		assert.equal(refunded, false);
		assert.equal(await consumedPointsOf(limiter), 1);
	});

	void it("does not go below zero when the window was already refunded", async () => {
		const limiter = newLimiter();
		await limiter.consume(KEY);
		const windowEndsAt = inOneMinute();

		const results = await Promise.all([
			refundAiRecapDailyQuota(limiter, "owner-1", windowEndsAt),
			refundAiRecapDailyQuota(limiter, "owner-1", windowEndsAt),
			refundAiRecapDailyQuota(limiter, "owner-1", windowEndsAt)
		]);

		assert.deepEqual(results, [true, false, false]);
		assert.equal(await consumedPointsOf(limiter), 0);
	});

	void it("only refunds the owner whose key was consumed", async () => {
		const limiter = newLimiter();
		await limiter.consume(KEY);

		const refunded = await refundAiRecapDailyQuota(
			limiter,
			"owner-2",
			inOneMinute()
		);

		assert.equal(refunded, false);
		assert.equal(await consumedPointsOf(limiter), 1);
	});
});
