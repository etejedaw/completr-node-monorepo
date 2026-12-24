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

module.exports = {
	async up(queryInterface) {
		const { sequelize } = queryInterface;
		await sequelize.transaction(async transaction => {
			await sequelize.query(
				`ALTER TABLE "UserGameTags" ADD COLUMN IF NOT EXISTS "code" VARCHAR(40);`,
				{ transaction }
			);

			const pending = await sequelize.query(
				`SELECT DISTINCT "tag" FROM "UserGameTags" WHERE "code" IS NULL;`,
				{ type: QueryTypes.SELECT, transaction }
			);
			if (pending.length > 0) {
				const tags = pending.map(row => row.tag);
				await sequelize.query(
					`UPDATE "UserGameTags" AS "gameTag"
					SET "code" = "filled"."code"
					FROM unnest($1::text[], $2::text[]) AS "filled"("tag", "code")
					WHERE "gameTag"."tag" = "filled"."tag" AND "gameTag"."code" IS NULL;`,
					{ bind: [tags, tags.map(toTagCode)], transaction }
				);
			}

			await sequelize.query(
				`ALTER TABLE "UserGameTags" ALTER COLUMN "code" SET NOT NULL;`,
				{ transaction }
			);
			await sequelize.query(
				`CREATE INDEX IF NOT EXISTS "usergametags_code_game_idx" ON "UserGameTags" ("code", "gameId");`,
				{ transaction }
			);
		});
	},

	async down(queryInterface) {
		await queryInterface.sequelize.query(
			`DROP INDEX IF EXISTS "usergametags_code_game_idx";`
		);
		await queryInterface.sequelize.query(
			`ALTER TABLE "UserGameTags" DROP COLUMN IF EXISTS "code";`
		);
	}
};
