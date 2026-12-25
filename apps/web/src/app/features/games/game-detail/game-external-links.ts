const NUMERIC_ID_PATTERN = /^\d+$/;
const IGDB_SHORT_ID_RADIX = 36;
const OPENCRITIC_PLACEHOLDER_SLUG = "game";

export const EXTERNAL_LINK_SOURCES: Record<
	string,
	{ label: string; url: (externalId: string) => string | null }
> = {
	rawg: { label: "RAWG", url: id => `https://rawg.io/games/${id}` },
	igdb: { label: "IGDB", url: numericIdUrl(igdbShortUrl) },
	steam: {
		label: "Steam",
		url: id => `https://store.steampowered.com/app/${id}`
	},
	metacritic: {
		label: "Metacritic",
		url: id => `https://www.metacritic.com/game/${id}`
	},
	hltb: {
		label: "HowLongToBeat",
		url: numericIdUrl(id => `https://howlongtobeat.com/game/${id}`)
	},
	opencritic: {
		label: "OpenCritic",
		url: numericIdUrl(
			id =>
				`https://opencritic.com/game/${id}/${OPENCRITIC_PLACEHOLDER_SLUG}`
		)
	}
};

function numericIdUrl(buildUrl: (numericId: string) => string) {
	return (externalId: string): string | null =>
		NUMERIC_ID_PATTERN.test(externalId) ? buildUrl(externalId) : null;
}

function igdbShortUrl(numericId: string): string {
	const shortId = Number(numericId).toString(IGDB_SHORT_ID_RADIX);
	return `https://www.igdb.com/g/${shortId}`;
}
