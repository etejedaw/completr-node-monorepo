import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import { RateLimiterMemory } from "rate-limiter-flexible";

import { ServiceError } from "../../src/common/errors/service-error";
import { uploadLimitError } from "../../src/library-imports/errors/library-imports.service-error";
import {
	refundQuota,
	reserveQuota
} from "../../src/library-imports/services/library-import-quota.service";

const DAY_SECONDS = 24 * 60 * 60;

function quota() {
	const limiter = new RateLimiterMemory({ points: 5, duration: DAY_SECONDS });
	const user = { id: randomUUID(), role: "user" };
	return {
		limiter,
		user,
		reserve: (role = "user") =>
			reserveQuota(limiter, { ...user, role }, uploadLimitError, true)
	};
}

function isUploadLimit(error: unknown) {
	assert.ok(error instanceof ServiceError);
	assert.equal(error.code, "LIBRARY_IMPORT_UPLOAD_LIMIT_REACHED");
	assert.ok(Date.parse(error.serviceError.retryAt ?? "") > Date.now());
	return true;
}

void describe("library import quota", () => {
	void it("allows five uploads and tells when the sixth is possible", async () => {
		const { reserve } = quota();
		for (let upload = 0; upload < 5; upload++) await reserve();

		await assert.rejects(reserve(), isUploadLimit);
	});

	void it("counts each user apart", async () => {
		const { limiter, reserve } = quota();
		for (let upload = 0; upload < 5; upload++) await reserve();

		assert.ok(
			await reserveQuota(
				limiter,
				{ id: randomUUID(), role: "user" },
				uploadLimitError,
				true
			)
		);
	});

	void it("gives back a refunded upload, and only that one", async () => {
		const { limiter, reserve } = quota();
		for (let upload = 0; upload < 4; upload++) await reserve();
		await refundQuota(limiter, await reserve());

		await reserve();
		await assert.rejects(reserve(), isUploadLimit);
	});

	void it("does not refund after the window ended nor without a reservation", async () => {
		const { limiter, user } = quota();
		const key = `user:${user.id}`;
		await refundQuota(limiter, null);
		await refundQuota(limiter, { key, windowEndsAt: new Date(0) });

		assert.equal(await limiter.get(key), null);
	});

	void it("does not limit moderators and admins", async () => {
		const { reserve } = quota();
		for (let upload = 0; upload < 8; upload++)
			assert.equal(await reserve("admin"), null);
	});
});
