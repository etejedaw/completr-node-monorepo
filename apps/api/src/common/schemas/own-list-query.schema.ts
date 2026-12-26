import type z from "zod";

import { OwnListLimitSchema } from "./own-list-limit.schema";
import { PaginatedSearchQuerySchema } from "./paginated-search-query.schema";

export const OwnListQuerySchema = PaginatedSearchQuerySchema.unwrap()
	.extend({ limit: OwnListLimitSchema.optional() })
	.readonly();

export type OwnListQuery = z.infer<typeof OwnListQuerySchema>;
