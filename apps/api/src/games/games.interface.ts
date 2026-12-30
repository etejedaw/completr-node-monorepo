import { type ExternalSource } from "../game-external/game-external.model";
import { type TimeSource } from "../game-times/game-time.model";
import { type ListProgress } from "../lists/lists.interface";
import { type RegisterGameDto } from "./dtos/register-game.dto";
import { type Game } from "./game.model";
import { type OnlineSearchSource } from "./games.types";

export interface GamesPagination {
	limit?: number;
	offset?: number;
}

export interface PagedGamesOptions {
	limit?: number;
	offset?: number;
}

export interface GamesSort {
	by?: string;
	order?: string;
}

export interface GamesRangeFilter {
	from?: number;
	to?: number;
}

export interface GamesMinMaxFilter {
	min?: number;
	max?: number;
}

export interface GamesCompilationFlags {
	isDlc?: boolean;
	isCompilation?: boolean;
	excludeCompilations?: boolean;
}

export interface GamesStatusFilters {
	includeInactive?: boolean;
	onlyInactive?: boolean;
}

export interface GamesMissingRelations {
	scores?: boolean;
	times?: boolean;
	platforms?: boolean;
}

export interface GamesExcludedSources {
	scoreSources?: readonly string[];
	timeSources?: readonly string[];
}

export interface GamesFilters {
	genres?: readonly string[];
	platforms?: readonly string[];
	releaseYear?: GamesRangeFilter;
	score?: GamesMinMaxFilter;
	duration?: GamesMinMaxFilter;
	flags?: GamesCompilationFlags;
	status?: GamesStatusFilters;
	missing?: GamesMissingRelations;
	excludedSources?: GamesExcludedSources;
}

export interface GamesQueryOptions {
	pagination?: GamesPagination;
	sort?: GamesSort;
	search?: string;
	filters?: GamesFilters;
	detailed?: boolean;
}

export interface SplitVariantInput {
	title: string;
	variant: string;
}

export interface EnrichedGameList {
	id: string;
	name: string;
	description: string | null | undefined;
	isOfficial: boolean;
	ownerUsername: string | null;
	progress: ListProgress;
}

export interface GameListsBundle {
	lists: EnrichedGameList[];
	myLists: {
		id: string;
		name: string;
		isPublic: boolean;
		contains: boolean;
	}[];
}

export interface ShowcaseGameRow {
	id: string;
	code: string;
	title: string;
	coverUrl: string | null;
	backgroundUrl: string | null;
	releaseYear: number | null;
	genres: string[];
	score: number | null;
	duration: number | null;
}

export interface GameScoreEntry {
	source: string;
	score: number;
}

export interface GameTimeEntry {
	source: TimeSource;
	duration: number;
}

export interface RegisterGameEnrichment {
	scores?: GameScoreEntry[];
	times?: GameTimeEntry[];
	genreSlugs?: string[];
}

export interface RawgMappedData {
	game: RegisterGameDto;
	enrichment: RegisterGameEnrichment;
}

export interface SourceValueExtractor<
	TPayload,
	TSource extends string = string
> {
	source: TSource;
	extract: (payload: TPayload) => number | null;
}

export interface ExtractedSourceValue<TSource extends string = string> {
	source: TSource;
	value: number;
}

export interface CatalogAssets {
	platformIds: string[];
	genreIds: string[];
	scores: GameScoreEntry[];
	times: GameTimeEntry[];
}

export interface InheritedAssets extends CatalogAssets {
	externals: { source: ExternalSource; externalId: string }[];
}

export interface CachedShowcase {
	games: ShowcaseGameRow[];
	fetchedAt: number;
}

export interface OnlineSearchCooldown {
	durationMs: number;
	now(): number;
}

export interface ResolvedOnlineGame {
	game: Game;
	justImported: boolean;
}

export interface OnlineSearchFound {
	available: true;
	source: OnlineSearchSource;
	games: Game[];
	importedIds: Set<string>;
}

export interface OnlineSearchUnavailable {
	available: false;
}

export interface ExternalGameDetail {
	source: OnlineSearchSource;
	externalId: string;
	title: string;
	description: string | null;
	coverUrl: string | null;
	backgroundUrl: string | null;
	releaseAt: string | null;
	platforms: string[];
	genres: string[];
	scores: GameScoreEntry[];
	times: GameTimeEntry[];
}

export interface CompilationWithParts {
	game: Game;
	parts: { game: Game; position: number }[];
}
