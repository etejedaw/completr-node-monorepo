import z from "zod";

import { MAX_OWN_LIST_PAGE_SIZE } from "../constants/pagination.constants";

export const OwnListLimitSchema = z.coerce
	.number()
	.int()
	.min(1)
	.max(MAX_OWN_LIST_PAGE_SIZE);
