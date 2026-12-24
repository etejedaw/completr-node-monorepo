import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../../database/sequelize.database";
import { type ActivityTagGame } from "./activity-tag-game.model";

class ActivityTag extends Model {
	declare id: string;
	declare activityId: string;
	declare tag: string;
	declare code: string;
	declare createdAt: Date;
	declare updatedAt: Date;
	declare ActivityTagGames?: ActivityTagGame[];
}

ActivityTag.init(
	{
		id: {
			type: DataTypes.UUID,
			primaryKey: true,
			allowNull: false,
			defaultValue: Sequelize.literal("gen_random_uuid()")
		},
		activityId: {
			type: DataTypes.UUID,
			allowNull: false
		},
		tag: {
			type: DataTypes.STRING(40),
			allowNull: false
		},
		code: {
			type: DataTypes.STRING(40),
			allowNull: false
		}
	},
	{
		sequelize,
		indexes: [{ unique: true, fields: ["activityId"] }]
	}
);

export { ActivityTag };
