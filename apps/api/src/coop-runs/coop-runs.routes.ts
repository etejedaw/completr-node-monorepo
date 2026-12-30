import { Router } from "express";

import { authMiddleware } from "../auth/auth.middleware";
import { userLimiter } from "../common/config/rate-limiter.config";
import { rateLimiterMiddleware } from "../common/middlewares/rate-limiter.middleware";
import { validateSchemaMiddleware } from "../common/middlewares/validate-schema.middleware";
import * as coopController from "./coop-runs.controller";
import { AddMemberSchema } from "./schemas/add-member.schema";
import { BacklogIdParamsSchema } from "./schemas/backlog-id-params.schema";
import { CandidatesQuerySchema } from "./schemas/candidates-query.schema";
import { MemberParamsSchema } from "./schemas/member-params.schema";
import { SyncSchema } from "./schemas/sync.schema";

const router = Router();

router.get(
	"/users/me/coop-partners",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter)
	],
	coopController.getPartners
);

router.get(
	"/users/me/backlog/:backlogId/coop",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(BacklogIdParamsSchema, "params")
	],
	coopController.getMembers
);

router.get(
	"/users/me/backlog/:backlogId/coop/candidates",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(BacklogIdParamsSchema, "params"),
		validateSchemaMiddleware(CandidatesQuerySchema, "query")
	],
	coopController.getCandidates
);

router.post(
	"/users/me/backlog/:backlogId/coop",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(BacklogIdParamsSchema, "params"),
		validateSchemaMiddleware(AddMemberSchema, "body")
	],
	coopController.postMember
);

router.delete(
	"/users/me/backlog/:backlogId/coop/:userId",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(MemberParamsSchema, "params")
	],
	coopController.deleteMember
);

router.post(
	"/users/me/backlog/:backlogId/coop/sync",
	[
		authMiddleware("user", "premium", "moderator"),
		rateLimiterMiddleware(userLimiter),
		validateSchemaMiddleware(BacklogIdParamsSchema, "params"),
		validateSchemaMiddleware(SyncSchema, "body")
	],
	coopController.postSync
);

export default router;
