import { type WikidataIdSource } from "./wikidata.constants";

export interface WikidataGame {
	itemId: string;
	labels: string[];
	releaseYear: number | null;
	rawgSlugs: string[];
	externalIds: Record<WikidataIdSource, string[]>;
}

export interface WikidataHltbQuery {
	rawgSlug: string | null;
	title: string;
}

export interface WikidataHltbCandidate {
	hltbId: string;
	label: string | null;
	releaseYear: number | null;
	rawgSlug: string | null;
}
