import z from "zod";

import { PaginationQuerySchema } from "../../common/schemas/pagination-query.schema";
import { LIBRARY_IMPORT_ROW_RESULTS } from "../library-imports.constants";

export const LibraryImportRowsQuerySchema = PaginationQuerySchema.unwrap()
	.extend({ result: z.enum(LIBRARY_IMPORT_ROW_RESULTS).optional() })
	.strict()
	.readonly();

export type LibraryImportRowsQuery = z.infer<
	typeof LibraryImportRowsQuerySchema
>;
