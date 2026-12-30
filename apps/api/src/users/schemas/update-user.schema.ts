import z from "zod";

import { AvatarUrlSchema } from "../../common/schemas/avatar-url.schema";
import { SafeTextSchema } from "../../common/schemas/safe-text.schema";
import { THEME_IDS } from "../constants/theme.constants";
import { VISIBILITY_LEVELS } from "../constants/visibility.constants";

const visibility = z.enum(VISIBILITY_LEVELS).optional();

export const UpdateUserSchema = z
	.object({
		name: SafeTextSchema.min(1).max(80).nonempty().optional(),
		bio: SafeTextSchema.min(1).max(250).nonempty().optional(),
		avatarUrl: AvatarUrlSchema.nullable().optional(),
		profileVisibility: visibility,
		queueVisibility: visibility,
		wishlistVisibility: visibility,
		favoriteVisibility: visibility,
		feedVisibility: visibility,
		backlogVisibility: visibility,
		shelfVisibility: visibility,
		listVisibility: visibility,
		platinumVisibility: visibility,
		franchiseVisibility: visibility,
		rewindVisibility: visibility,
		tagVisibility: visibility,
		acceptFollowRequests: z.boolean().optional(),
		theme: z.enum(THEME_IDS as [string, ...string[]]).optional(),
		largePagesEnabled: z.boolean().optional(),
		compilationPromptsEnabled: z.boolean().optional()
	})
	.strict()
	.readonly();
