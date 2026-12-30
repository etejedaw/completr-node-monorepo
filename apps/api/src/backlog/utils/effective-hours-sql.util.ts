import { CURRENT_PARTS_SQL } from "../backlog-compilation.constants";

export function effectiveHoursSql(publicOnly: boolean) {
	const onlyPublic = publicOnly ? ` AND run."isPublic" = true` : "";
	return `(CASE WHEN "Backlog"."isCompilationSummary" THEN (
		SELECT ROUND(SUM(latest."realDuration")::numeric, 2)::float8
		FROM (
			SELECT DISTINCT ON (run."gameId") run."realDuration"
			FROM "Backlogs" run
			WHERE run."userId" = "Backlog"."userId"
				AND run."gameId" IN (SELECT part."id" FROM ${CURRENT_PARTS_SQL})
				AND run."status" = 'completed'
				AND (run."compilationGameId" IS NULL OR run."compilationGameId" = "Backlog"."gameId")${onlyPublic}
			ORDER BY run."gameId", run."finishedAt" DESC NULLS LAST, run."createdAt" DESC, run."id" DESC
		) latest
	) ELSE "Backlog"."realDuration" END)`;
}
