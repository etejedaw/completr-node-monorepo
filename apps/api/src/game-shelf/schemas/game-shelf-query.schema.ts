import z from "zod";

import { OwnListQuerySchema } from "../../common/schemas/own-list-query.schema";
import { MoodTagsFilterSchema } from "../../mood-tags/schemas/mood-tags-filter.schema";

export const GameShelfQuerySchema = OwnListQuerySchema.unwrap()
	.extend({
		game_id: z.uuid().optional(),
		mood_tags: MoodTagsFilterSchema.optional()
	})
	.strict()
	.readonly();

export type GameShelfQuery = z.infer<typeof GameShelfQuerySchema>;
