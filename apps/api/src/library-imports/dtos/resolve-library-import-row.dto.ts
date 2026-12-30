import type z from "zod";

import { type ResolveLibraryImportRowSchema } from "../schemas/resolve-library-import-row.schema";

export type ResolveLibraryImportRowDto = z.infer<
	typeof ResolveLibraryImportRowSchema
>;
