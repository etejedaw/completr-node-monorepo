import "./rewind-today-env.setup";

import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import { PinoLogger } from "../../src/common/logger/pino.logger";
import * as iaServiceError from "../../src/ia/errors/ia.service-error";
import { type Platform } from "../../src/platforms/platform.model";
import * as refundService from "../../src/rewind/services/rewind-ai-refund.service";
import { type RewindAiSpend } from "../../src/rewind/rewind-generation.types";
import { rewindAiRecapDailyLimiter } from "../../src/rewind/rewind-rate-limiter.config";
import { type Rewind } from "../../src/rewind/rewind.model";
import { runRecap } from "../../src/rewind/services/rewind-ai-recap.service";
import * as rewindEditionsService from "../../src/rewind-editions/services/rewind-editions.service";
import { useTestDatabase } from "../helpers/database.helper";
import { createGame, createPlatform } from "../helpers/factories.helper";
import {
	type Account,
	addRun,
	findRewindRow,
	generate,
	mockAiRecap,
	mockPremiumStats,
	openRewindEdition2026,
	regenerateStored,
	signUpOn,
	storeRewind
} from "./rewind-generation.helper";

const MINUTE_MS = 60_000;

let platform: Platform;

function tokenSpendingFailure() {
	return Promise.reject(iaServiceError.invalidOutputError("schema mismatch"));
}

function providerDownFailure() {
	return Promise.reject(iaServiceError.providerUnavailableError("503"));
}

function quotaKeyOf(player: Account) {
	return `user:${player.user.id}`;
}

async function playerWithRun(role: Account["user"]["role"] = "premium") {
	const player = await signUpOn("2025-01-15T00:00:00.000Z", role);
	const game = await createGame();
	await addRun(player, game, platform, {
		startedAt: "2026-02-01",
		finishedAt: "2026-03-10",
		realDuration: 20
	});
	return player;
}

async function regenerateOk(player: Account) {
	const response = await regenerateStored(player, 2026);
	assert.equal(response.status, 200);
}

async function regenerationsLeftOf(player: Account) {
	return (await findRewindRow(player, 2026))?.regenerationsLeft;
}

function captureRecapLogs() {
	const errorLog = mock.method(
		PinoLogger.prototype,
		"error",
		() => undefined
	);
	return () =>
		errorLog.mock.calls
			.map(call => call.arguments)
			.filter(([operation]) => operation === "runRecap")
			.map(([, , extra]) => extra as { refunded: boolean; code: string });
}

async function runFailingRecap(
	player: Account,
	record: Rewind,
	input: {
		spend: RewindAiSpend | null;
		dailyQuotaWindowEndsAt?: Date | null;
	}
) {
	const edition = await rewindEditionsService.findRewindEditionByYear(2026);
	assert.ok(edition);
	await record.update({
		aiRecapStatus: "pending",
		aiRecapRequestedAt: new Date()
	});
	return runRecap({
		owner: player.user,
		record,
		calendar: {
			today: new Date("2026-12-15"),
			firstYear: 2025,
			edition,
			upcomingEdition: null
		},
		reusablePremiumStats: null,
		premiumAccess: { allowed: true, source: "role", expiresAt: null },
		spend: input.spend,
		dailyQuotaWindowEndsAt: input.dailyQuotaWindowEndsAt ?? null
	});
}

useTestDatabase(async () => {
	platform = await createPlatform();
	await openRewindEdition2026();
});

afterEach(() => {
	mock.restoreAll();
});

void describe("refunding a recap that failed after spending AI tokens", () => {
	void it("refunds the first two failures, charges the third, and logs what was refunded", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const recapLogs = captureRecapLogs();

		const first = await generate(player, 2026).expect(201);
		assert.equal(first.body.data.ownerControls.aiRecapState, "failed");
		assert.equal(await regenerationsLeftOf(player), 2);

		await regenerateOk(player);
		assert.equal(await regenerationsLeftOf(player), 2);

		await regenerateOk(player);
		assert.equal(await regenerationsLeftOf(player), 1);

		assert.deepEqual(
			recapLogs().map(log => [log.code, log.refunded]),
			[
				["IA_INVALID_OUTPUT", true],
				["IA_INVALID_OUTPUT", true],
				["IA_INVALID_OUTPUT", false]
			]
		);
	});

	void it("refunds the roll for an unusable response and for a timeout alike", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		const failing = mockAiRecap(() =>
			Promise.reject(iaServiceError.invalidResponseError("not json"))
		);

		await generate(player, 2026).expect(201);
		assert.equal(await regenerationsLeftOf(player), 2);

		failing.mock.mockImplementation(() =>
			Promise.reject(iaServiceError.timeoutError("slow"))
		);
		await regenerateOk(player);
		assert.equal(await regenerationsLeftOf(player), 2);
	});

	void it("counts the cap per user", async () => {
		const unlucky = await playerWithRun();
		const other = await playerWithRun();
		mockPremiumStats();
		const failing = mockAiRecap(tokenSpendingFailure);
		await generate(unlucky, 2026).expect(201);
		await regenerateOk(unlucky);
		await regenerateOk(unlucky);
		assert.equal(await regenerationsLeftOf(unlucky), 1);

		await generate(other, 2026).expect(201);

		assert.equal(await regenerationsLeftOf(other), 2);
		assert.equal(failing.mock.callCount(), 4);
	});

	void it("refunds the grace instead of a roll", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 2,
			graceUsed: true
		});

		await runFailingRecap(player, record, { spend: "grace" });
		await record.reload();
		assert.equal(record.graceUsed, false);
		assert.equal(record.regenerationsLeft, 2);

		await record.update({ graceUsed: true });
		await runFailingRecap(player, record, { spend: "grace" });
		await record.reload();
		assert.equal(record.graceUsed, false);

		await record.update({ graceUsed: true });
		await runFailingRecap(player, record, { spend: "grace" });
		await record.reload();
		assert.equal(record.graceUsed, true);
		assert.equal(record.regenerationsLeft, 2);
	});

	void it("shares the cap between rolls and grace", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 1,
			graceUsed: true
		});

		await runFailingRecap(player, record, { spend: "grace" });
		await runFailingRecap(player, record, { spend: "regeneration" });
		await record.reload();
		assert.equal(record.graceUsed, false);
		assert.equal(record.regenerationsLeft, 2);

		await runFailingRecap(player, record, { spend: "regeneration" });
		await record.reload();
		assert.equal(record.regenerationsLeft, 2);
	});

	void it("refunds nothing and keeps the cap intact when the generation spent nothing", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const recapLogs = captureRecapLogs();
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0,
			graceUsed: true
		});

		for (let attempt = 0; attempt < 4; attempt++)
			await runFailingRecap(player, record, { spend: null });
		await record.reload();
		assert.equal(record.regenerationsLeft, 0);
		assert.equal(record.graceUsed, true);

		await runFailingRecap(player, record, { spend: "regeneration" });
		await runFailingRecap(player, record, { spend: "regeneration" });
		await record.reload();
		assert.equal(record.regenerationsLeft, 2);
		assert.deepEqual(
			recapLogs().map(log => log.refunded),
			[false, false, false, false, true, true]
		);
	});

	void it("applies the cap to roles exempt from the daily limit as well", async () => {
		const admin = await playerWithRun("admin");
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);

		await generate(admin, 2026).expect(201);
		await regenerateOk(admin);
		assert.equal(await regenerationsLeftOf(admin), 2);

		await regenerateOk(admin);
		assert.equal(await regenerationsLeftOf(admin), 1);
	});

	void it("never refunds more than the cap when several failures land at once", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});

		const outcomes = await Promise.all(
			Array.from({ length: 6 }, () =>
				runFailingRecap(player, record, { spend: "regeneration" })
			)
		);

		assert.deepEqual(outcomes, Array(6).fill(false));
		await record.reload();
		assert.equal(record.regenerationsLeft, 2);
	});
});

void describe("refunding a recap that failed without spending AI tokens", () => {
	void it("always refunds and never counts toward the cap", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		const failing = mockAiRecap(providerDownFailure);
		const recapLogs = captureRecapLogs();

		await generate(player, 2026).expect(201);
		for (let attempt = 0; attempt < 4; attempt++)
			await regenerateOk(player);
		assert.equal(await regenerationsLeftOf(player), 2);

		failing.mock.mockImplementation(tokenSpendingFailure);
		await regenerateOk(player);
		await regenerateOk(player);
		assert.equal(await regenerationsLeftOf(player), 2);
		await regenerateOk(player);
		assert.equal(await regenerationsLeftOf(player), 1);

		assert.deepEqual(
			recapLogs().map(log => log.refunded),
			[true, true, true, true, true, true, true, false]
		);
	});

	void it("refunds when the AI is not configured or the failure happens before calling it", async () => {
		const player = await playerWithRun();
		const failing = mockAiRecap(() =>
			Promise.reject(iaServiceError.notConfiguredError())
		);
		mockPremiumStats(() => {
			throw new Error("stats bug");
		});

		await generate(player, 2026).expect(201);
		assert.equal(await regenerationsLeftOf(player), 2);
		assert.equal(failing.mock.callCount(), 0);

	});
});

void describe("giving back the daily AI recap quota", () => {
	async function consumeDailyPoint(player: Account) {
		const { msBeforeNext } = await rewindAiRecapDailyLimiter.consume(
			quotaKeyOf(player)
		);
		return new Date(Date.now() + msBeforeNext);
	}

	async function dailyPointsConsumed(player: Account) {
		return (
			(await rewindAiRecapDailyLimiter.get(quotaKeyOf(player)))
				?.consumedPoints ?? null
		);
	}

	void it("gives the point back together with the roll while its window is live", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});
		const dailyQuotaWindowEndsAt = await consumeDailyPoint(player);
		await consumeDailyPoint(player);

		await runFailingRecap(player, record, {
			spend: "regeneration",
			dailyQuotaWindowEndsAt
		});

		assert.equal(await dailyPointsConsumed(player), 1);
		await record.reload();
		assert.equal(record.regenerationsLeft, 1);
	});

	void it("gives the point back when no tokens were spent, without using the cap", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(providerDownFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});

		for (let attempt = 0; attempt < 3; attempt++) {
			const dailyQuotaWindowEndsAt = await consumeDailyPoint(player);
			await runFailingRecap(player, record, {
				spend: "regeneration",
				dailyQuotaWindowEndsAt
			});
		}

		assert.equal(await dailyPointsConsumed(player), 0);
		await record.reload();
		assert.equal(record.regenerationsLeft, 3);
	});

	void it("keeps the point consumed once the refund cap is exhausted", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});
		const dailyQuotaWindowEndsAt = await consumeDailyPoint(player);
		await runFailingRecap(player, record, { spend: "regeneration" });
		await runFailingRecap(player, record, { spend: "regeneration" });

		await runFailingRecap(player, record, {
			spend: "regeneration",
			dailyQuotaWindowEndsAt
		});

		assert.equal(await dailyPointsConsumed(player), 1);
		await record.reload();
		assert.equal(record.regenerationsLeft, 2);
	});

	void it("gives back nothing of the daily quota when the window already ended", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(providerDownFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});
		await consumeDailyPoint(player);

		await runFailingRecap(player, record, {
			spend: "regeneration",
			dailyQuotaWindowEndsAt: new Date(Date.now() - MINUTE_MS)
		});

		assert.equal(await dailyPointsConsumed(player), 1);
		await record.reload();
		assert.equal(record.regenerationsLeft, 1);
	});

	void it("never leaves negative points when the window no longer exists", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(providerDownFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});

		await runFailingRecap(player, record, {
			spend: "regeneration",
			dailyQuotaWindowEndsAt: new Date(Date.now() + MINUTE_MS)
		});

		assert.equal(await dailyPointsConsumed(player), null);
		await rewindAiRecapDailyLimiter.consume(quotaKeyOf(player));
		await rewindAiRecapDailyLimiter.consume(quotaKeyOf(player));
		await assert.rejects(
			rewindAiRecapDailyLimiter.consume(quotaKeyOf(player))
		);
	});

	void it("does not give back any quota when the daily point was never consumed", async () => {
		const player = await playerWithRun("admin");
		mockPremiumStats();
		mockAiRecap(providerDownFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});

		await runFailingRecap(player, record, {
			spend: "regeneration",
			dailyQuotaWindowEndsAt: null
		});

		assert.equal(await dailyPointsConsumed(player), null);
		await record.reload();
		assert.equal(record.regenerationsLeft, 1);
	});

	void it("gives back nothing when the generation spent no roll nor grace", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(providerDownFailure);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 1
		});
		const dailyQuotaWindowEndsAt = await consumeDailyPoint(player);

		await runFailingRecap(player, record, {
			spend: null,
			dailyQuotaWindowEndsAt
		});

		assert.equal(await dailyPointsConsumed(player), 1);
		await record.reload();
		assert.equal(record.regenerationsLeft, 1);
	});
});

void describe("logging a failed recap", () => {
	void it("still logs the original cause when the refund itself throws, and surfaces the new error", async () => {
		const player = await playerWithRun();
		mockPremiumStats();
		mockAiRecap(tokenSpendingFailure);
		const recapLogs = captureRecapLogs();
		mock.method(refundService, "refundFailedRecap", () =>
			Promise.reject(new Error("refund exploded"))
		);
		const record = await storeRewind(player, 2026, {
			premiumAccessKind: "premium",
			regenerationsLeft: 0
		});

		await assert.rejects(
			runFailingRecap(player, record, { spend: "regeneration" }),
			/refund exploded/
		);

		assert.deepEqual(
			recapLogs().map(log => [log.code, log.refunded]),
			[["IA_INVALID_OUTPUT", false]]
		);
	});
});
