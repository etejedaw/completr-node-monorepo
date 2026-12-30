import z from "zod";

export const UploadLibraryImportQuerySchema = z
	.object({
		is_public: z
			.enum(["true", "false"])
			.default("true")
			.transform(value => value === "true")
	})
	.strict()
	.readonly();

export type UploadLibraryImportQuery = z.infer<
	typeof UploadLibraryImportQuerySchema
>;
