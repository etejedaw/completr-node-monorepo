import { type ScrapingFetch } from "../../scraping/scraping.types";
import { MAX_GET_URL_LENGTH } from "../wikidata.constants";

export function sendLongQueriesAsPost(fetchUrl: ScrapingFetch): ScrapingFetch {
	return (input, init) => {
		if (input.length <= MAX_GET_URL_LENGTH) return fetchUrl(input, init);

		const url = new URL(input);
		return fetchUrl(`${url.origin}${url.pathname}`, {
			...init,
			method: "POST",
			body: url.searchParams
		});
	};
}
