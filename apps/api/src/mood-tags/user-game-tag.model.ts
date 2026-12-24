import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../database/sequelize.database";
import { MAX_TAG_CODE_LENGTH } from "./mood-tags.constants";

class UserGameTag extends Model {
	declare id: string;
	declare userId: string;
	declare gameId: string;
	declare tag: string;
	declare code: string;
	declare createdAt: Date;
}

UserGameTag.init(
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
		gameId: {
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
		}
	},
	{
		sequelize,
		indexes: [
			{ unique: true, fields: ["userId", "gameId", "code"] },
			{ fields: ["userId", "code"] },
			{ fields: ["gameId", "tag"] },
			{ fields: ["tag", "gameId"] },
			{ fields: ["code", "gameId"] }
		],
		updatedAt: false
	}
);

export { UserGameTag };
