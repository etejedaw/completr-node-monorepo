import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../database/sequelize.database";
import { MAX_TAG_CODE_LENGTH } from "./mood-tags.constants";

class MoodTagMeta extends Model {
	declare id: string;
	declare userId: string;
	declare tag: string;
	declare code: string;
	declare description: string | null;
	declare favoriteOrder: number | null;
	declare icon: string | null;
	declare color: string | null;
	declare createdAt: Date;
	declare updatedAt: Date;
}

MoodTagMeta.init(
	{
		id: {
			type: DataTypes.UUID,
			primaryKey: true,
			allowNull: false,
			defaultValue: Sequelize.literal("gen_random_uuid()")
		},
		userId: {
			type: DataTypes.UUID,
			allowNull: false
		},
		tag: {
			type: DataTypes.STRING(40),
			allowNull: false
		},
		code: {
			type: DataTypes.STRING(MAX_TAG_CODE_LENGTH),
			allowNull: false
		},
		description: {
			type: DataTypes.STRING(255),
			allowNull: true
		},
		favoriteOrder: {
			type: DataTypes.INTEGER,
			allowNull: true
		},
		icon: {
			type: DataTypes.STRING(50),
			allowNull: true,
			defaultValue: null
		},
		color: {
			type: DataTypes.STRING(20),
			allowNull: true,
			defaultValue: null
		}
	},
	{
		sequelize,
		tableName: "MoodTagMetas",
		indexes: [{ unique: true, fields: ["userId", "code"] }]
	}
);

export { MoodTagMeta };
