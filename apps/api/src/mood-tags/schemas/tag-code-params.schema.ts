import z from "zod";

import { MAX_TAG_CODE_LENGTH } from "../mood-tags.constants";

export const TagCodeParamsSchema = z
	.object({
		code: z.string().min(1).max(MAX_TAG_CODE_LENGTH)
	})
	.strict()
	.readonly();

export type TagCodeParams = z.infer<typeof TagCodeParamsSchema>;
