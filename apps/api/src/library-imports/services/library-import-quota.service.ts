import { type RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";

import { type ServiceError } from "../../common/errors/service-error";
import { type RequestUser } from "../../common/interfaces/request-user.interface";
import {
	isRateLimitExempt,
	isRateLimitingActive
} from "../../common/middlewares/rate-limiter.middleware";
import { type QuotaReservation } from "../library-imports.interface";

function resolveRetryAt(rejection: unknown) {
	if (!(rejection instanceof RateLimiterRes)) return undefined;
	return new Date(Date.now() + rejection.msBeforeNext).toISOString();
}

export async function reserveQuota(
	limiter: RateLimiterMemory,
	user: Pick<RequestUser, "id" | "role">,
	toLimitError: (rawError: unknown, retryAt?: string) => ServiceError,
	isLimitingActive = isRateLimitingActive()
): Promise<QuotaReservation | null> {
	if (!isLimitingActive || isRateLimitExempt(user.role)) return null;
	const key = `user:${user.id}`;
	try {
		const { msBeforeNext } = await limiter.consume(key);
		return { key, windowEndsAt: new Date(Date.now() + msBeforeNext) };
	} catch (error) {
		throw toLimitError(error, resolveRetryAt(error));
	}
}

export async function refundQuota(
	limiter: RateLimiterMemory,
	reservation: QuotaReservation | null
): Promise<void> {
	if (!reservation || reservation.windowEndsAt.getTime() <= Date.now())
		return;
	await limiter.reward(reservation.key);
}
