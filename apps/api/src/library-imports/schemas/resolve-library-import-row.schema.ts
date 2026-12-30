import z from "zod";

export const ResolveLibraryImportRowSchema = z
	.object({ gameId: z.uuid() })
	.strict()
	.readonly();
