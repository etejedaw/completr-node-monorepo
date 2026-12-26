import type z from "zod";

import { OwnListLimitSchema } from "../../common/schemas/own-list-limit.schema";
import { BacklogQuerySchema } from "./backlog-query.schema";

export const OwnBacklogQuerySchema = BacklogQuerySchema.unwrap()
	.extend({ limit: OwnListLimitSchema.optional() })
	.readonly();

export type OwnBacklogQuery = z.infer<typeof OwnBacklogQuerySchema>;
