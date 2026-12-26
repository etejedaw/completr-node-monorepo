import z from "zod";

import { MAX_PAGE_SIZE } from "../constants/pagination.constants";

export const PaginationQuerySchema = z
	.object({
		limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
		offset: z.coerce.number().int().min(0).optional()
	})
	.readonly();

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;
