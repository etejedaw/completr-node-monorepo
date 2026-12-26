import type z from "zod";

import { OwnListQuerySchema } from "../../common/schemas/own-list-query.schema";
import { MoodTagsFilterSchema } from "../../mood-tags/schemas/mood-tags-filter.schema";

export const FavoritesQuerySchema = OwnListQuerySchema.unwrap()
	.extend({ mood_tags: MoodTagsFilterSchema.optional() })
	.readonly();

export type FavoritesQuery = z.infer<typeof FavoritesQuerySchema>;
