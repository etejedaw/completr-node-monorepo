import { type FindAttributeOptions, literal } from "sequelize";

import { COMPILATION_PARTS_COUNT_SQL } from "../backlog-compilation.constants";
import { effectiveHoursSql } from "./effective-hours-sql.util";

export function buildBacklogReadAttributes(
	publicOnly: boolean
): FindAttributeOptions {
	return {
		exclude: ["realDuration"],
		include: [
			[literal(effectiveHoursSql(publicOnly)), "realDuration"],
			[literal(COMPILATION_PARTS_COUNT_SQL), "compilationPartsCount"]
		]
	};
}
