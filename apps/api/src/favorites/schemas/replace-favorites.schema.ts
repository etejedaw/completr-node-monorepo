import z from "zod";

import { MAX_OWN_LIST_PAGE_SIZE } from "../../common/constants/pagination.constants";

export const ReplaceFavoritesSchema = z
	.object({
		gameIds: z
			.uuid()
			.array()
			.max(MAX_OWN_LIST_PAGE_SIZE)
			.refine(ids => new Set(ids).size === ids.length, {
				message: "Duplicate gameIds are not allowed"
			})
	})
	.strict()
	.readonly();
