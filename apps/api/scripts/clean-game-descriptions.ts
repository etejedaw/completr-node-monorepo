import { parseArgs } from "node:util";

import { Op } from "sequelize";

import { PinoLogger } from "../src/common/logger/pino.logger";
import { initDatabase } from "../src/database/init.database";
import { sequelize } from "../src/database/sequelize.database";
import { Game } from "../src/games/game.model";
import { keepEnglishDescription } from "../src/games/utils/keep-english-description.util";

const logger = new PinoLogger("clean-game-descriptions");

const BATCH_SIZE = 200;

function findBatch(afterId: string | undefined) {
	return Game.findAll({
		attributes: ["id", "code", "description"],
		where: {
			description: { [Op.ne]: null },
			...(afterId && { id: { [Op.gt]: afterId } })
		},
		order: [["id", "ASC"]],
		limit: BATCH_SIZE
	});
}

function listRemovedLines(before: string, after: string) {
	const keptLines = after.split("\n").map(line => line.trim());
	let next = 0;
	return before.split(/\r?\n/).filter(line => {
		if (line.trim() !== keptLines[next]) return true;
		next += 1;
		return false;
	});
}

async function updateIfUnchanged(id: string, before: string, after: string) {
	const [affected] = await Game.update(
		{ description: after },
		{ where: { id, description: before } }
	);
	return affected > 0;
}

export async function cleanGameDescriptions(shouldApply: boolean) {
	const totals = { scanned: 0, changed: 0, written: 0, skipped: 0 };
	let games = await findBatch(undefined);

	while (games.length > 0) {
		for (const { id, code, description } of games) {
			totals.scanned += 1;
			const cleaned = keepEnglishDescription(description);
			if (cleaned === description) continue;

			totals.changed += 1;
			logger.info("change", "found", {
				code,
				lengthBefore: description.length,
				lengthAfter: cleaned.length,
				removed: listRemovedLines(description, cleaned).join("\n")
			});
			if (!shouldApply) continue;

			if (await updateIfUnchanged(id, description, cleaned)) {
				totals.written += 1;
			} else {
				totals.skipped += 1;
				logger.warn("write", "skipped", { code });
			}
		}
		games = await findBatch(games.at(-1)?.id);
	}

	return totals;
}

async function main() {
	const { values } = parseArgs({
		options: { apply: { type: "boolean", default: false } }
	});

	await initDatabase();
	const totals = await cleanGameDescriptions(values.apply);

	logger.info("clean", values.apply ? "applied" : "dry-run", totals);
}

if (require.main === module) {
	void main()
		.catch(error => {
			console.error(
				`clean-game-descriptions failed: ${error instanceof Error ? error.message : String(error)}`
			);
			process.exitCode = 1;
		})
		.finally(() => sequelize.close());
}
