export const CURRENT_PARTS_SQL = `"CompilationItems" item
	JOIN "Games" part ON part."id" = item."childGameId" AND part."isActive"
	WHERE item."parentGameId" = "Backlog"."gameId"`;

export const COMPILATION_PARTS_COUNT_SQL = `(CASE WHEN "Backlog"."isCompilationSummary" THEN (SELECT COUNT(*)::int FROM ${CURRENT_PARTS_SQL}) END)`;
