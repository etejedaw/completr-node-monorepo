import z from "zod";

import { MAX_TAG_CODE_LENGTH } from "../mood-tags.constants";

export const UserTagParamsSchema = z
	.object({
		username: z.string(),
		code: z.string().min(1).max(MAX_TAG_CODE_LENGTH)
	})
	.strict()
	.readonly();

export type UserTagParams = z.infer<typeof UserTagParamsSchema>;
