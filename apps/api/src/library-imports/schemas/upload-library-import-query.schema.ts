import z from "zod";

import { LIBRARY_IMPORT_TYPES } from "../library-imports.constants";

export const UploadLibraryImportQuerySchema = z
	.object({
		type: z.enum(LIBRARY_IMPORT_TYPES).default("library"),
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
