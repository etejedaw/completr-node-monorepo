import { type ExternalIdLookupSource } from "../games/games.constants";

export const REWIND_FREEZE_SCHEDULE = "*/10 * * * *";
export const REWIND_FREEZE_SCHEDULER_NAME = "rewind-freeze";

export const NIGHTLY_EXTERNAL_DATA_SCHEDULE = "0 4 * * *";
export const NIGHTLY_EXTERNAL_DATA_TIMEZONE = "America/Santiago";
export const NIGHTLY_EXTERNAL_DATA_SCHEDULER_NAME = "nightly-external-data";
export const NIGHTLY_EXTERNAL_DATA_GAMES_LIMIT = 200;

const MINUTE_MS = 60 * 1000;

export const NIGHTLY_EXTERNAL_DATA_RETRY_DELAYS_MS = [
	30 * MINUTE_MS,
	60 * MINUTE_MS
] as const;

export const JOB_TYPES = {
	populateRawg: "populate_rawg",
	populateExternalData: "populate_external_data",
	completeExternalIds: "complete_external_ids",
	calculateRatings: "calculate_ratings",
	calculateDurations: "calculate_durations",
	recomputePopularity: "recompute_popularity",
	cleanupCoopRuns: "cleanup_coop_runs",
	rewindFreeze: "rewind_freeze"
} as const;

export const ACTIVE_JOB_STATUSES = ["pending", "running"];

export const JOBS_LIST_LIMIT = 20;

export const MIN_COMMUNITY_SAMPLE_RATIO = 0.1;

export const MIN_COMMUNITY_SAMPLE_SIZE = 2;

export const RAWG_POPULATE_REQUEST_INTERVAL_MS = 1100;

export const MAX_CONSECUTIVE_TRANSIENT_FAILURES = 3;

export const EXTERNAL_DATA_SOURCE_LABELS = {
	metacritic: "Metacritic",
	hltb: "HLTB",
	igdb: "IGDB"
} as const;

export const HLTB_ID_LOOKUP_LABEL = "HLTB ID lookup";

export const TEMPORARY_FAILURE_SUFFIXES = [
	"_TIMEOUT",
	"_REQUEST_ERROR"
] as const;

export const WIKIDATA_PARSE_ERROR = "WIKIDATA_PARSE_ERROR";

export const FIRST_SERVER_ERROR_STATUS = 500;

export const INTERRUPTED_JOB_RESULT =
	"Interrupted: the API restarted before the job finished";

export const TALLY_KEY_BY_STATUS = {
	updated: "updated",
	not_found: "notFound",
	ambiguous: "ambiguous",
	no_data: "noData",
	failed: "failed"
} as const;
export const COMMUNITY_AGGREGATION_BATCH_SIZE = 500;

export const EXTERNAL_ID_SOURCE_LABELS: Record<ExternalIdLookupSource, string> =
	{
		hltb: "HLTB",
		opencritic: "OpenCritic",
		steam: "Steam",
		metacritic: "Metacritic"
	};
