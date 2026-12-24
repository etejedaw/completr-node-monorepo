"use strict";

const { QueryTypes } = require("sequelize");
const slugify = require("slugify");

const MAX_CODE_LENGTH = 40;

function normalizeTag(input) {
	return input
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ");
}

function toTagCode(rawTag) {
	const tag = normalizeTag(rawTag);
	const words = tag
		.replaceAll("+", " plus ")
		.replaceAll("#", " sharp ")
		.replaceAll("/", " ");
	const slug = slugify(words, {
		replacement: "-",
		lower: true,
		strict: true
	});
	const code =
		slug.length > MAX_CODE_LENGTH
			? slug.slice(0, MAX_CODE_LENGTH).replace(/-$/, "")
			: slug;
	return code || words.trim().replace(/\s+/g, "-") || tag;
}

async function runInTransaction(queryInterface, statements) {
	const { sequelize } = queryInterface;
	await sequelize.transaction(async transaction => {
		for (const statement of statements)
			await sequelize.query(statement, { transaction });
	});
}

const LATEST_VERSIONS = `
	SELECT DISTINCT ON ("userId", "code") "userId", "code", "tag"
	FROM (
		SELECT "userId", "code", "tag", "createdAt" FROM "UserGameTags"
		UNION ALL
		SELECT "userId", "code", "tag", "createdAt" FROM "MoodTagMetas"
	) AS "version"
	ORDER BY "userId", "code", "createdAt" DESC, "tag" ASC`;

const MERGE_VERSIONS = [
	`CREATE TEMP TABLE "LatestTagVersions" ON COMMIT DROP AS ${LATEST_VERSIONS};`,
	`CREATE TEMP TABLE "MergedTagMetas" ON COMMIT DROP AS
	SELECT
		(ARRAY_AGG("meta"."id" ORDER BY ("meta"."tag" = "latest"."tag") DESC, "meta"."createdAt" DESC, "meta"."id"))[1] AS "keptId",
		"meta"."userId",
		"meta"."code",
		(ARRAY_AGG("meta"."description" ORDER BY ("meta"."tag" = "latest"."tag") DESC, "meta"."createdAt" DESC, "meta"."id") FILTER (WHERE "meta"."description" IS NOT NULL))[1] AS "description",
		(ARRAY_AGG("meta"."icon" ORDER BY ("meta"."tag" = "latest"."tag") DESC, "meta"."createdAt" DESC, "meta"."id") FILTER (WHERE "meta"."icon" IS NOT NULL))[1] AS "icon",
		(ARRAY_AGG("meta"."color" ORDER BY ("meta"."tag" = "latest"."tag") DESC, "meta"."createdAt" DESC, "meta"."id") FILTER (WHERE "meta"."color" IS NOT NULL))[1] AS "color",
		MIN("meta"."favoriteOrder") AS "favoriteOrder"
	FROM "MoodTagMetas" AS "meta"
	JOIN "LatestTagVersions" AS "latest"
		ON "latest"."userId" = "meta"."userId" AND "latest"."code" = "meta"."code"
	GROUP BY "meta"."userId", "meta"."code"
	HAVING COUNT(*) > 1;`,
	`DELETE FROM "MoodTagMetas" AS "meta"
	USING "MergedTagMetas" AS "merged"
	WHERE "meta"."userId" = "merged"."userId"
		AND "meta"."code" = "merged"."code"
		AND "meta"."id" <> "merged"."keptId";`,
	`UPDATE "MoodTagMetas" AS "meta"
	SET "description" = "merged"."description",
		"icon" = "merged"."icon",
		"color" = "merged"."color",
		"favoriteOrder" = "merged"."favoriteOrder"
	FROM "MergedTagMetas" AS "merged"
	WHERE "meta"."id" = "merged"."keptId";`,
	`UPDATE "MoodTagMetas" AS "meta"
	SET "favoriteOrder" = "ranked"."position" - 1
	FROM (
		SELECT "id", ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "favoriteOrder" ASC, "id" ASC) AS "position"
		FROM "MoodTagMetas"
		WHERE "favoriteOrder" IS NOT NULL
	) AS "ranked"
	WHERE "meta"."id" = "ranked"."id"
		AND "meta"."favoriteOrder" <> "ranked"."position" - 1;`,
	`DELETE FROM "UserGameTags" AS "gameTag"
	USING (
		SELECT "id", ROW_NUMBER() OVER (PARTITION BY "userId", "gameId", "code" ORDER BY "createdAt" ASC, "id" ASC) AS "position"
		FROM "UserGameTags"
	) AS "ranked"
	WHERE "gameTag"."id" = "ranked"."id" AND "ranked"."position" > 1;`,
	...["MoodTagMetas", "UserGameTags"].map(
		table => `UPDATE "${table}" AS "owned"
	SET "tag" = "latest"."tag"
	FROM "LatestTagVersions" AS "latest"
	WHERE "owned"."userId" = "latest"."userId"
		AND "owned"."code" = "latest"."code"
		AND "owned"."tag" <> "latest"."tag";`
	),
	`UPDATE "ActivityTags" AS "activityTag"
	SET "tag" = "latest"."tag"
	FROM "Activities" AS "activity", "LatestTagVersions" AS "latest"
	WHERE "activity"."id" = "activityTag"."activityId"
		AND "latest"."userId" = "activity"."userId"
		AND "latest"."code" = "activityTag"."code"
		AND "activityTag"."tag" <> "latest"."tag";`
];

const UNIQUE_CODES = [
	`ALTER TABLE "MoodTagMetas" ALTER COLUMN "code" SET NOT NULL;`,
	`DROP INDEX IF EXISTS "moodtagmetas_user_tag_uniq";`,
	`CREATE UNIQUE INDEX IF NOT EXISTS "moodtagmetas_user_code_uniq" ON "MoodTagMetas" ("userId", "code");`,
	`DROP INDEX IF EXISTS "usergametags_user_game_tag_uniq";`,
	`CREATE UNIQUE INDEX IF NOT EXISTS "usergametags_user_game_code_uniq" ON "UserGameTags" ("userId", "gameId", "code");`,
	`DROP INDEX IF EXISTS "usergametags_user_tag_idx";`,
	`CREATE INDEX IF NOT EXISTS "usergametags_user_code_idx" ON "UserGameTags" ("userId", "code");`
];

module.exports = {
	async up(queryInterface) {
		const { sequelize } = queryInterface;
		await sequelize.transaction(async transaction => {
			await sequelize.query(
				`ALTER TABLE "MoodTagMetas" ADD COLUMN IF NOT EXISTS "code" VARCHAR(40);`,
				{ transaction }
			);
			const pending = await sequelize.query(
				`SELECT DISTINCT "tag" FROM "MoodTagMetas" WHERE "code" IS NULL;`,
				{ type: QueryTypes.SELECT, transaction }
			);
			if (pending.length > 0) {
				const tags = pending.map(row => row.tag);
				await sequelize.query(
					`UPDATE "MoodTagMetas" AS "meta"
					SET "code" = "filled"."code"
					FROM unnest($1::text[], $2::text[]) AS "filled"("tag", "code")
					WHERE "meta"."tag" = "filled"."tag" AND "meta"."code" IS NULL;`,
					{ bind: [tags, tags.map(toTagCode)], transaction }
				);
			}
			for (const statement of [...MERGE_VERSIONS, ...UNIQUE_CODES])
				await sequelize.query(statement, { transaction });
		});
	},

	async down(queryInterface) {
		await runInTransaction(queryInterface, [
			`DROP INDEX IF EXISTS "usergametags_user_code_idx";`,
			`CREATE INDEX IF NOT EXISTS "usergametags_user_tag_idx" ON "UserGameTags" ("userId", "tag");`,
			`DROP INDEX IF EXISTS "usergametags_user_game_code_uniq";`,
			`CREATE UNIQUE INDEX IF NOT EXISTS "usergametags_user_game_tag_uniq" ON "UserGameTags" ("userId", "gameId", "tag");`,
			`DROP INDEX IF EXISTS "moodtagmetas_user_code_uniq";`,
			`CREATE UNIQUE INDEX IF NOT EXISTS "moodtagmetas_user_tag_uniq" ON "MoodTagMetas" ("userId", "tag");`,
			`ALTER TABLE "MoodTagMetas" DROP COLUMN IF EXISTS "code";`
		]);
	}
};
