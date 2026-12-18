import { type RateLimiterMemory } from "rate-limiter-flexible";

import {
	isRateLimitExempt,
	isRateLimitingActive
} from "../../common/middlewares/rate-limiter.middleware";
import { type User } from "../../users/user.model";
import * as rewindServiceError from "../errors/rewind.service-error";
import { resolveAiRecapQuotaKey } from "./resolve-ai-recap-quota-key.util";
import { resolveQuotaRetryAt } from "./resolve-quota-retry-at.util";

export async function consumeAiRecapDailyQuota(
	limiter: RateLimiterMemory,
	owner: Pick<User, "id" | "role">
): Promise<Date | null> {
	if (!isRateLimitingActive() || isRateLimitExempt(owner.role)) return null;
	try {
		const { msBeforeNext } = await limiter.consume(
			resolveAiRecapQuotaKey(owner.id)
		);
		return new Date(Date.now() + msBeforeNext);
	} catch (error) {
		throw rewindServiceError.aiRecapDailyLimitError(
			error,
			resolveQuotaRetryAt(error)
		);
	}
}
