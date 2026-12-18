import { RateLimiterRes } from "rate-limiter-flexible";

export function resolveQuotaRetryAt(rejection: unknown): string | undefined {
	if (!(rejection instanceof RateLimiterRes)) return undefined;
	return new Date(Date.now() + rejection.msBeforeNext).toISOString();
}
