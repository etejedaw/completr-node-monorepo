import {
	PUBLICATION_PROPERTY,
	RAWG_SLUG_PROPERTY,
	TITLE_LANGUAGES,
	WIKIDATA_ID_PROPERTIES
} from "../wikidata.constants";
import { escapeSparqlString } from "./escape-sparql-string.util";

const ID_PROPERTIES = Object.values(WIKIDATA_ID_PROPERTIES)
	.map(property => `wdt:${property}`)
	.join(" ");

const LITERAL_LANGUAGES = ["", ...TITLE_LANGUAGES]
	.map(language => `"${language}"`)
	.join(", ");

export function buildGamesByRawgSlugsQuery(slugs: readonly string[]) {
	const literals = distinctTexts(slugs).map(quote);
	return buildGamesQuery(literals, [
		`?item wdt:${RAWG_SLUG_PROPERTY} ?match .`
	]);
}

export function buildGamesByTitlesQuery(titles: readonly string[]) {
	const literals = distinctTexts(titles).flatMap(title =>
		TITLE_LANGUAGES.map(language => `${quote(title)}@${language}`)
	);
	return buildGamesQuery(literals, [
		"?item rdfs:label ?match .",
		`FILTER EXISTS { VALUES ?idProperty { ${ID_PROPERTIES} } ?item ?idProperty ?anyId . }`
	]);
}

function buildGamesQuery(
	matchLiterals: readonly string[],
	itemPatterns: readonly string[]
): string | null {
	if (matchLiterals.length === 0) return null;

	return [
		"SELECT DISTINCT ?item ?property ?value WHERE {",
		`  VALUES ?match { ${matchLiterals.join(" ")} }`,
		...itemPatterns.map(pattern => `  ${pattern}`),
		`  VALUES ?property { ${ID_PROPERTIES} wdt:${RAWG_SLUG_PROPERTY} wdt:${PUBLICATION_PROPERTY} rdfs:label }`,
		"  ?item ?property ?value .",
		`  FILTER(LANG(?value) IN (${LITERAL_LANGUAGES}))`,
		"}"
	].join("\n");
}

function distinctTexts(texts: readonly string[]) {
	return [...new Set(texts.map(text => text.trim()).filter(Boolean))];
}

function quote(text: string) {
	return `"${escapeSparqlString(text)}"`;
}
