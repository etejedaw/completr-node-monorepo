import z from "zod";

import { PaginationQuerySchema } from "../../common/schemas/pagination-query.schema";
import { MAX_IMPORTS_PAGE_SIZE } from "../library-imports.constants";

export const LibraryImportsQuerySchema = PaginationQuerySchema.unwrap()
	.extend({
		limit: z.coerce
			.number()
			.int()
			.min(1)
			.max(MAX_IMPORTS_PAGE_SIZE)
			.optional()
	})
	.strict()
	.readonly();

export type LibraryImportsQuery = z.infer<typeof LibraryImportsQuerySchema>;
