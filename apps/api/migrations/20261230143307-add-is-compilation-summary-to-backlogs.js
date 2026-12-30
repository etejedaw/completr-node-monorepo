"use strict";

module.exports = {
	async up(queryInterface) {
		await queryInterface.sequelize.query(
			`ALTER TABLE "Backlogs" ADD COLUMN IF NOT EXISTS "isCompilationSummary" BOOLEAN NOT NULL DEFAULT false;`
		);
		await queryInterface.sequelize.query(
			`CREATE UNIQUE INDEX IF NOT EXISTS "backlogs_compilation_summary_unique"
			ON "Backlogs" ("userId", "gameId")
			WHERE "isCompilationSummary";`
		);
	},

	async down(queryInterface) {
		await queryInterface.sequelize.query(
			`DROP INDEX IF EXISTS "backlogs_compilation_summary_unique";`
		);
		await queryInterface.sequelize.query(
			`ALTER TABLE "Backlogs" DROP COLUMN IF EXISTS "isCompilationSummary";`
		);
	}
};
