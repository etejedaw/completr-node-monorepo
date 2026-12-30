import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../database/sequelize.database";
import { type Game } from "../games/game.model";
import {
	LIBRARY_IMPORT_ROW_RESULTS,
	type LibraryImportRowResult,
	ROW_TITLE_MAX_LENGTH
} from "./library-imports.constants";
import { type LibraryImportRowReason } from "./library-imports.types";

class LibraryImportRow extends Model {
	declare id: string;
	declare importId: string;
	declare position: number;
	declare title: string;
	declare steamId: string | null;
	declare result: LibraryImportRowResult;
	declare reason: LibraryImportRowReason | null;
	declare candidateGameIds: string[];
	declare gameId: string | null;
	declare gameShelfId: string | null;
	declare createdAt: Date;
	declare updatedAt: Date;
	declare Game?: Game | null;
}

LibraryImportRow.init(
	{
		id: {
			type: DataTypes.UUID,
			primaryKey: true,
			allowNull: false,
			defaultValue: Sequelize.literal("gen_random_uuid()")
		},
		importId: {
			type: DataTypes.UUID,
			allowNull: false
		},
		position: {
			type: DataTypes.INTEGER,
			allowNull: false
		},
		title: {
			type: DataTypes.STRING(ROW_TITLE_MAX_LENGTH),
			allowNull: false
		},
		steamId: {
			type: DataTypes.STRING(10),
			allowNull: true
		},
		result: {
			type: DataTypes.ENUM(...LIBRARY_IMPORT_ROW_RESULTS),
			allowNull: false,
			defaultValue: "pending"
		},
		reason: {
			type: DataTypes.STRING(50),
			allowNull: true
		},
		candidateGameIds: {
			type: DataTypes.ARRAY(DataTypes.UUID),
			allowNull: false,
			defaultValue: []
		},
		gameId: {
			type: DataTypes.UUID,
			allowNull: true
		},
		gameShelfId: {
			type: DataTypes.UUID,
			allowNull: true
		}
	},
	{ sequelize }
);

export { LibraryImportRow };
