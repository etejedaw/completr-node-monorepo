import z from "zod";

import { EXTERNAL_SOURCES } from "../../game-external/game-external.model";

const WITHOUT_CONTROL_CHARACTERS = /^\P{Cc}+$/u;

export const GameExternalParamSchema = z
	.object({
		source: z.enum(EXTERNAL_SOURCES),
		externalId: z.string().max(255).regex(WITHOUT_CONTROL_CHARACTERS)
	})
	.strict()
	.readonly();

export type GameExternalParam = z.infer<typeof GameExternalParamSchema>;
