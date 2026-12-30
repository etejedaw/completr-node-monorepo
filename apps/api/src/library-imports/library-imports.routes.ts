import { Router } from "express";

import { authMiddleware } from "../auth/auth.middleware";
import { userLimiter } from "../common/config/rate-limiter.config";
import { exportFormatAccessMiddleware } from "../common/middlewares/export-format-access.middleware";
import { exportFormatNegotiationMiddleware } from "../common/middlewares/export-format-negotiation.middleware";
import { rateLimiterMiddleware } from "../common/middlewares/rate-limiter.middleware";
import { validateSchemaMiddleware } from "../common/middlewares/validate-schema.middleware";
import { libraryImportUploadMiddleware } from "./library-import-upload.middleware";
import * as libraryImportsController from "./library-imports.controller";
import { LibraryImportIdParamSchema } from "./schemas/library-import-id-params.schema";
import { LibraryImportRowParamsSchema } from "./schemas/library-import-row-params.schema";
import { LibraryImportRowsQuerySchema } from "./schemas/library-import-rows-query.schema";
import { LibraryImportsQuerySchema } from "./schemas/library-imports-query.schema";
import { ResolveLibraryImportRowSchema } from "./schemas/resolve-library-import-row.schema";
import { UploadLibraryImportQuerySchema } from "./schemas/upload-library-import-query.schema";

const router = Router({ mergeParams: true });

router.post(
	"/",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(UploadLibraryImportQuerySchema, "query"),
		libraryImportUploadMiddleware
	],
	libraryImportsController.postLibraryImport
);

router.get(
	"/",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportsQuerySchema, "query")
	],
	libraryImportsController.getLibraryImports
);

router.get(
	"/latest",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter)
	],
	libraryImportsController.getLatestLibraryImport
);

router.get(
	"/:importId",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportIdParamSchema, "params")
	],
	libraryImportsController.getLibraryImport
);

router.get(
	"/:importId/rows",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportIdParamSchema, "params"),
		validateSchemaMiddleware(LibraryImportRowsQuerySchema, "query")
	],
	libraryImportsController.getLibraryImportRows
);

router.get(
	"/:importId/rows/export",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportIdParamSchema, "params"),
		exportFormatNegotiationMiddleware,
		exportFormatAccessMiddleware
	],
	libraryImportsController.getLibraryImportRowsExport
);

router.post(
	"/:importId/retry",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportIdParamSchema, "params")
	],
	libraryImportsController.postLibraryImportRetry
);

router.get(
	"/:importId/rows/:rowId/candidates",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportRowParamsSchema, "params")
	],
	libraryImportsController.getLibraryImportRowCandidates
);

router.post(
	"/:importId/rows/:rowId/resolve",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportRowParamsSchema, "params"),
		validateSchemaMiddleware(ResolveLibraryImportRowSchema, "body")
	],
	libraryImportsController.postLibraryImportRowResolve
);

router.post(
	"/:importId/undo",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportIdParamSchema, "params")
	],
	libraryImportsController.postLibraryImportUndo
);

router.get(
	"/:importId/suggestions",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(LibraryImportIdParamSchema, "params")
	],
	libraryImportsController.getLibraryImportSuggestions
);

export default router;
