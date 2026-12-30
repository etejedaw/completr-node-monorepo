import z from "zod";

import { MAX_COOP_PARTNERS_IN_FILTER } from "../backlog.constants";

export const CoopWithFilterSchema = z
	.string()
	.transform(value => [
		...new Set(
			value
				.split(",")
				.map(id => id.trim().toLowerCase())
				.filter(Boolean)
		)
	])
	.pipe(z.uuid().array().min(1).max(MAX_COOP_PARTNERS_IN_FILTER));
