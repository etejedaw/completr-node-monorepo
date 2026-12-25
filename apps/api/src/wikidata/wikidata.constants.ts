export const SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";

export const SPARQL_JSON_HEADERS = {
	Accept: "application/sparql-results+json"
};

export const WIKIDATA_HTTP_OPTIONS = {
	minDelayMs: 1000,
	jitterMs: 500,
	backgroundMaxRetryAfterMs: 10 * 60_000
};

export const MAX_GET_URL_LENGTH = 4000;

export const WIKIDATA_ID_PROPERTIES = {
	hltb: "P2816",
	opencritic: "P2864",
	steam: "P1733",
	metacritic: "P12054"
} as const;

export type WikidataIdSource = keyof typeof WIKIDATA_ID_PROPERTIES;

export const RAWG_SLUG_PROPERTY = "P9968";

export const PUBLICATION_PROPERTY = "P577";

export const DIRECT_PROPERTY_PREFIX = "http://www.wikidata.org/prop/direct/";

export const LABEL_PROPERTY = "http://www.w3.org/2000/01/rdf-schema#label";

export const TITLE_LANGUAGES = ["en", "mul"] as const;

export const HLTB_ID_PATTERN = /^\d+$/;

export const SPARQL_STRING_ESCAPES: Record<string, string> = {
	"\\": "\\\\",
	'"': '\\"',
	"\n": "\\n",
	"\r": "\\r",
	"\t": "\\t",
	"\b": "\\b",
	"\f": "\\f"
};

export const SPARQL_STRING_SPECIAL_CHARS = /["\\\n\r\t\b\f]/g;
