import { DataTypes, Model, Sequelize } from "sequelize";

import { sequelize } from "../database/sequelize.database";
import { type LibraryImportRow } from "./library-import-row.model";
import {
	LIBRARY_IMPORT_STATUSES,
	LIBRARY_IMPORT_TYPES,
	type LibraryImportStatus,
	type LibraryImportType
} from "./library-imports.constants";

class LibraryImport extends Model {
	declare id: string;
	declare userId: string;
	declare type: LibraryImportType;
	declare status: LibraryImportStatus;
	declare isPublic: boolean;
	declare totalRows: number;
	declare rawgLookups: number;
	declare hasNewCatalogGames: boolean;
	declare queuedAt: Date;
	declare completedAt: Date | null;
	declare createdAt: Date;
	declare updatedAt: Date;
	declare LibraryImportRows?: LibraryImportRow[];
}

LibraryImport.init(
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
			type: DataTypes.ENUM(...LIBRARY_IMPORT_TYPES),
			allowNull: false,
			defaultValue: "library"
		},
		status: {
			type: DataTypes.ENUM(...LIBRARY_IMPORT_STATUSES),
			allowNull: false,
			defaultValue: "queued"
		},
		isPublic: {
			type: DataTypes.BOOLEAN,
			allowNull: false,
			defaultValue: true
		},
		totalRows: {
			type: DataTypes.INTEGER,
			allowNull: false
		},
		rawgLookups: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0
		},
		hasNewCatalogGames: {
			type: DataTypes.BOOLEAN,
			allowNull: false,
			defaultValue: false
		},
		queuedAt: {
			type: DataTypes.DATE,
			allowNull: false,
			defaultValue: DataTypes.NOW
		},
		completedAt: {
			type: DataTypes.DATE,
			allowNull: true
		}
	},
	{ sequelize }
);

export { LibraryImport };
