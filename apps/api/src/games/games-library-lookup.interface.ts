import { type ExternalSource } from "../game-external/game-external.model";
import { type RawgClient } from "../rawg/rawg.provider";
import { type RawgMappedData } from "./games.interface";
import { type OnlineSearchSource } from "./games.types";
import {
	type ExternalDataRequestPacer,
	type IgdbSource
} from "./games-external-data.interface";
import { type LibraryGameMatch } from "./games-library-lookup.types";

export type { LibraryGameMatch } from "./games-library-lookup.types";

export interface LibraryGameQuery {
	steamId: string;
	title: string;
}

export interface LibraryExternalLookupOptions {
	allowRawg: boolean;
}

export interface LibraryOnlineLookupResult {
	matches: Map<string, LibraryGameMatch>;
	rawgLookups: number;
}

export interface LibraryCatalogGame {
	id: string;
	title: string;
	code: string;
	releaseAt?: Date | string | null;
	isActive: boolean;
}

export interface LibraryExternalId {
	source: ExternalSource;
	externalId: string;
}

export interface LibraryExternalGame {
	source: OnlineSearchSource;
	externalId: string;
	confirmedSteamId: string | null;
	isBundle: boolean;
	loadDetail(): Promise<RawgMappedData | null>;
}

export interface LibraryExternalReference {
	externalId: string;
	title: string;
}

export interface LibraryOnlineLookupDependencies {
	rawg: RawgClient;
	getIgdbSource(): IgdbSource | null;
	getIgdbRequestPacer(): ExternalDataRequestPacer;
	registerGame(
		mapped: RawgMappedData,
		importedFrom: { source: OnlineSearchSource; externalId: string },
		externalIds: LibraryExternalId[]
	): Promise<LibraryCatalogGame>;
}
