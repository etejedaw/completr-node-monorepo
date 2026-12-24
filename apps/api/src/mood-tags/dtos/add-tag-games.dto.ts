import type z from "zod";

import { type AddTagGamesSchema } from "../schemas/add-tag-games.schema";

export type AddTagGamesDto = z.infer<typeof AddTagGamesSchema>;
