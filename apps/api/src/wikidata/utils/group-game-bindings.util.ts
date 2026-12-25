import { parseReleaseYear } from "../../scraping/utils/parse-release-year.util";
import {
	DIRECT_PROPERTY_PREFIX,
	LABEL_PROPERTY,
	PUBLICATION_PROPERTY,
	RAWG_SLUG_PROPERTY,
	WIKIDATA_ID_PROPERTIES,
	type WikidataIdSource
} from "../wikidata.constants";
import { type WikidataGame } from "../wikidata.interface";
import { readBindingValue } from "./read-binding-value.util";

const ID_SOURCES = Object.keys(WIKIDATA_ID_PROPERTIES) as WikidataIdSource[];

export function groupGameBindings(
	bindings: readonly Record<string, unknown>[]
): WikidataGame[] {
	const games = new Map<string, WikidataGame>();

	for (const binding of bindings) {
		const itemId = readBindingValue(binding, "item");
		const property = readBindingValue(binding, "property");
		const value = readBindingValue(binding, "value")?.trim();
		if (!itemId || !property || !value) continue;

		const game = games.get(itemId) ?? emptyGame(itemId);
		games.set(itemId, game);
		addProperty(game, property, value);
	}

	return [...games.values()];
}

function emptyGame(itemId: string): WikidataGame {
	return {
		itemId,
		labels: [],
		releaseYear: null,
		rawgSlugs: [],
		externalIds: { hltb: [], opencritic: [], steam: [], metacritic: [] }
	};
}

function addProperty(game: WikidataGame, property: string, value: string) {
	if (property === LABEL_PROPERTY) return addDistinct(game.labels, value);
	if (property === directProperty(RAWG_SLUG_PROPERTY))
		return addDistinct(game.rawgSlugs, value);
	if (property === directProperty(PUBLICATION_PROPERTY)) {
		game.releaseYear = earliestYear(
			game.releaseYear,
			parseReleaseYear(value)
		);
		return;
	}

	const source = ID_SOURCES.find(
		idSource =>
			property === directProperty(WIKIDATA_ID_PROPERTIES[idSource])
	);
	if (source) addDistinct(game.externalIds[source], value);
}

function directProperty(property: string) {
	return `${DIRECT_PROPERTY_PREFIX}${property}`;
}

function addDistinct(values: string[], value: string) {
	if (!values.includes(value)) values.push(value);
}

function earliestYear(current: number | null, candidate: number | null) {
	if (current === null || candidate === null) return current ?? candidate;
	return Math.min(current, candidate);
}
