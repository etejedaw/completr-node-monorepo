import { type RateLimiterMemory } from "rate-limiter-flexible";

import { resolveAiRecapQuotaKey } from "./resolve-ai-recap-quota-key.util";

export async function refundAiRecapDailyQuota(
	limiter: RateLimiterMemory,
	ownerId: string,
	windowEndsAt: Date | null
): Promise<boolean> {
	if (!windowEndsAt || windowEndsAt.getTime() <= Date.now()) return false;
	const key = resolveAiRecapQuotaKey(ownerId);
	const window = await limiter.get(key);
	if (!window || window.msBeforeNext <= 0) return false;
	const { consumedPoints } = await limiter.reward(key);
	if (consumedPoints >= 0) return true;
	await limiter.penalty(key);
	return false;
}
