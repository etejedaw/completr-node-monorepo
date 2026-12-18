import { type RecapRefundInput } from "../rewind-generation.interface";
import { type RewindAiSpend } from "../rewind-generation.types";
import {
	rewindAiRecapDailyLimiter,
	rewindAiRecapRefundLimiter
} from "../rewind-rate-limiter.config";
import { Rewind as RewindModel } from "../rewind.model";
import { claimAiRecapRefund } from "../utils/claim-ai-recap-refund.util";
import { refundAiRecapDailyQuota } from "../utils/refund-ai-recap-daily-quota.util";

async function refundAiSpend(
	recordId: string,
	spend: RewindAiSpend
): Promise<void> {
	const where = { id: recordId };
	if (spend === "grace") {
		await RewindModel.update({ graceUsed: false }, { where });
		return;
	}
	await RewindModel.increment("regenerationsLeft", { by: 1, where });
}

export async function refundFailedRecap({
	ownerId,
	recordId,
	spend,
	dailyQuotaWindowEndsAt,
	spentTokens
}: RecapRefundInput): Promise<boolean> {
	if (!spend) return false;
	if (spentTokens) {
		const claimed = await claimAiRecapRefund(
			rewindAiRecapRefundLimiter,
			ownerId
		);
		if (!claimed) return false;
	}
	await refundAiSpend(recordId, spend);
	await refundAiRecapDailyQuota(
		rewindAiRecapDailyLimiter,
		ownerId,
		dailyQuotaWindowEndsAt
	);
	return true;
}
