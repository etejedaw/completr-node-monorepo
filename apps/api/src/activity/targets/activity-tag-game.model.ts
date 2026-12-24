import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../../database/sequelize.database";
import { type Game } from "../../games/game.model";

class ActivityTagGame extends Model {
	declare id: string;
	declare activityTagId: string;
	declare gameId: string;
	declare createdAt: Date;
	declare updatedAt: Date;
	declare Game: Game;
}

ActivityTagGame.init(
	{
		id: {
			type: DataTypes.UUID,
			primaryKey: true,
			allowNull: false,
			defaultValue: Sequelize.literal("gen_random_uuid()")
		},
		activityTagId: {
			type: DataTypes.UUID,
			allowNull: false
		},
		gameId: {
			type: DataTypes.UUID,
			allowNull: false
		}
	},
	{
		sequelize,
		indexes: [
			{ unique: true, fields: ["activityTagId", "gameId"] },
			{ fields: ["gameId"] }
		]
	}
);

export { ActivityTagGame };
