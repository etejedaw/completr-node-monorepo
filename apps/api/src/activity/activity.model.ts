import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../database/sequelize.database";
import { type User } from "../users/user.model";
import { type ActivityGame } from "./targets/activity-game.model";
import { type ActivityList } from "./targets/activity-list.model";
import { type ActivityTag } from "./targets/activity-tag.model";
import { type ActivityUser } from "./targets/activity-user.model";

export const ACTIVITY_TYPES = [
	"backlog_added",
	"backlog_completed",
	"backlog_abandoned",
	"backlog_endless",
	"backlog_playing",
	"backlog_not_started",
	"queue_added",
	"wishlist_added",
	"shelf_added",
	"favorite_added",
	"list_created",
	"list_followed",
	"user_followed",
	"user_followed_by",
	"game_reviewed",
	"game_platinumed",
	"coop_tagged",
	"games_tagged"
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

class Activity extends Model {
	declare id: string;
	declare userId: string;
	declare type: ActivityType;
	declare metadata: Record<string, unknown> | null;
	declare createdAt: Date;
	declare updatedAt: Date;
	declare User: User;
	declare ActivityGame: ActivityGame | null;
	declare ActivityList: ActivityList | null;
	declare ActivityUser: ActivityUser | null;
	declare ActivityTag: ActivityTag | null;
}

Activity.init(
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
		type: {
			type: DataTypes.STRING,
			allowNull: false
		},
		metadata: {
			type: DataTypes.JSONB,
			allowNull: true
		}
	},
	{
		sequelize,
		indexes: [{ fields: ["userId", "createdAt"] }]
	}
);

export { Activity };
