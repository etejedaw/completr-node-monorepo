"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
	async up(queryInterface) {
		await queryInterface.sequelize.query(`
			DO $$ BEGIN
				CREATE TYPE "enum_LibraryImports_type" AS ENUM ('library', 'wishlist');
			EXCEPTION WHEN duplicate_object THEN null; END $$;

			DO $$ BEGIN
				CREATE TYPE "enum_LibraryImports_status" AS ENUM ('queued', 'running', 'completed', 'failed', 'undone');
			EXCEPTION WHEN duplicate_object THEN null; END $$;

			DO $$ BEGIN
				CREATE TYPE "enum_LibraryImportRows_result" AS ENUM (
					'pending', 'added', 'already_owned', 'duplicate', 'not_found', 'ambiguous',
					'limit_reached', 'source_unavailable', 'invalid', 'undone'
				);
			EXCEPTION WHEN duplicate_object THEN null; END $$;

			CREATE TABLE IF NOT EXISTS "LibraryImports" (
				id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
				"userId" UUID NOT NULL REFERENCES "Users"(id) ON DELETE CASCADE,
				type "enum_LibraryImports_type" NOT NULL DEFAULT 'library',
				status "enum_LibraryImports_status" NOT NULL DEFAULT 'queued',
				"isPublic" BOOLEAN NOT NULL DEFAULT true,
				"totalRows" INTEGER NOT NULL,
				"rawgLookups" INTEGER NOT NULL DEFAULT 0,
				"hasNewCatalogGames" BOOLEAN NOT NULL DEFAULT false,
				"queuedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
				"completedAt" TIMESTAMP WITH TIME ZONE,
				"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
				"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
			);

			CREATE UNIQUE INDEX IF NOT EXISTS "LibraryImports_userId_active_uidx"
			ON "LibraryImports"("userId") WHERE status IN ('queued', 'running');

			CREATE INDEX IF NOT EXISTS "LibraryImports_userId_queuedAt_idx"
			ON "LibraryImports"("userId", "queuedAt");

			CREATE TABLE IF NOT EXISTS "LibraryImportRows" (
				id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
				"importId" UUID NOT NULL REFERENCES "LibraryImports"(id) ON DELETE CASCADE,
				position INTEGER NOT NULL,
				title VARCHAR(300) NOT NULL,
				"steamId" VARCHAR(10),
				result "enum_LibraryImportRows_result" NOT NULL DEFAULT 'pending',
				reason VARCHAR(50),
				"candidateGameIds" UUID[] NOT NULL DEFAULT '{}',
				"gameId" UUID REFERENCES "Games"(id) ON DELETE SET NULL,
				"gameShelfId" UUID REFERENCES "GameShelves"(id) ON DELETE SET NULL,
				"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
				"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
			);

			CREATE UNIQUE INDEX IF NOT EXISTS "LibraryImportRows_importId_position_uidx"
			ON "LibraryImportRows"("importId", position);

			CREATE INDEX IF NOT EXISTS "LibraryImportRows_importId_result_idx"
			ON "LibraryImportRows"("importId", result);

			CREATE INDEX IF NOT EXISTS "LibraryImportRows_gameId_idx"
			ON "LibraryImportRows"("gameId");

			CREATE INDEX IF NOT EXISTS "LibraryImportRows_gameShelfId_idx"
			ON "LibraryImportRows"("gameShelfId");
		`);
	},

	async down(queryInterface) {
		await queryInterface.sequelize.query(`
			DROP TABLE IF EXISTS "LibraryImportRows";
			DROP TABLE IF EXISTS "LibraryImports";
			DROP TYPE IF EXISTS "enum_LibraryImportRows_result";
			DROP TYPE IF EXISTS "enum_LibraryImports_status";
			DROP TYPE IF EXISTS "enum_LibraryImports_type";
		`);
	}
};
