import { localizedLocation, notFoundPagePath } from "./locale-routing.ts";

type Environment = {
	ASSETS: { fetch(request: Request): Promise<Response> };
};

function redirectToLocale(location: string): Response {
	return new Response(null, {
		status: 302,
		headers: {
			Location: location,
			Vary: "Accept-Language",
			"Cache-Control": "no-store",
			"Strict-Transport-Security": "max-age=31536000; includeSubDomains"
		}
	});
}

async function notFound(pageUrl: URL, assets: Environment["ASSETS"]) {
	const page = await assets.fetch(new Request(pageUrl));
	return new Response(page.body, { status: 404, headers: page.headers });
}

export default {
	async fetch(request: Request, environment: Environment): Promise<Response> {
		const url = new URL(request.url);
		const acceptLanguage = request.headers.get("Accept-Language");
		const location = localizedLocation(url, acceptLanguage);
		if (location) {
			return redirectToLocale(location);
		}
		const pageUrl = new URL(notFoundPagePath(url, acceptLanguage), url);
		return notFound(pageUrl, environment.ASSETS);
	}
};
