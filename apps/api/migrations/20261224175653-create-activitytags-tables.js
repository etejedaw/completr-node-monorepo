"use strict";

module.exports = {
	async up(queryInterface) {
		await queryInterface.sequelize.query(`
			CREATE TABLE IF NOT EXISTS "ActivityTags" (
				id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
				"activityId" UUID NOT NULL UNIQUE REFERENCES "Activities"(id) ON DELETE CASCADE,
				tag VARCHAR(40) NOT NULL,
				code VARCHAR(255) NOT NULL,
				"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
				"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
			);

			CREATE TABLE IF NOT EXISTS "ActivityTagGames" (
				id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
				"activityTagId" UUID NOT NULL REFERENCES "ActivityTags"(id) ON DELETE CASCADE,
				"gameId" UUID NOT NULL REFERENCES "Games"(id) ON DELETE CASCADE,
				"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
				"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
			);

			CREATE UNIQUE INDEX IF NOT EXISTS "ActivityTagGames_activityTagId_gameId_uidx"
			ON "ActivityTagGames"("activityTagId", "gameId");

			CREATE INDEX IF NOT EXISTS "ActivityTagGames_gameId_idx"
			ON "ActivityTagGames"("gameId");
		`);
	},

	async down(queryInterface) {
		await queryInterface.sequelize.query(`
			DROP TABLE IF EXISTS "ActivityTagGames";
			DROP TABLE IF EXISTS "ActivityTags";
			DELETE FROM "Activities" WHERE type = 'games_tagged';
		`);
	}
};
