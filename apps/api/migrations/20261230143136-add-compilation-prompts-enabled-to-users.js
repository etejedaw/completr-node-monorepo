"use strict";

module.exports = {
	async up(queryInterface) {
		await queryInterface.sequelize.query(
			`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "compilationPromptsEnabled" BOOLEAN NOT NULL DEFAULT true;`
		);
	},

	async down(queryInterface) {
		await queryInterface.sequelize.query(
			`ALTER TABLE "Users" DROP COLUMN IF EXISTS "compilationPromptsEnabled";`
		);
	}
};
