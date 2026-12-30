import z from "zod";

export const LibraryImportRowParamsSchema = z
	.object({ importId: z.uuid(), rowId: z.uuid() })
	.strict()
	.readonly();

export type LibraryImportRowParams = z.infer<
	typeof LibraryImportRowParamsSchema
>;
