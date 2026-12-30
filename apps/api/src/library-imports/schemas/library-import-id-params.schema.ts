import z from "zod";

export const LibraryImportIdParamSchema = z
	.object({ importId: z.uuid() })
	.strict()
	.readonly();

export type LibraryImportIdParam = z.infer<typeof LibraryImportIdParamSchema>;
