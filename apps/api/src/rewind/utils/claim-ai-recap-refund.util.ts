import { type RateLimiterMemory } from "rate-limiter-flexible";

import { resolveAiRecapQuotaKey } from "./resolve-ai-recap-quota-key.util";

export async function claimAiRecapRefund(
	limiter: RateLimiterMemory,
	ownerId: string
): Promise<boolean> {
	try {
		await limiter.consume(resolveAiRecapQuotaKey(ownerId));
		return true;
	} catch {
		return false;
	}
}
