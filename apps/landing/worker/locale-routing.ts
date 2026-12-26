const supportedLocales = ["es", "en"] as const;
const fallbackLocale = "en";

type Locale = (typeof supportedLocales)[number];

// matches "/", "/privacy", "/changelog/2/" and "/gracias/"
const unprefixedPage = /^\/(?:(?:privacy|changelog|gracias)(?:\/.*)?)?$/;

function toSupportedLocale(value: string | undefined): Locale | undefined {
	return supportedLocales.find(locale => locale === value);
}

export function preferredLocale(acceptLanguage: string | null): Locale {
	const primarySubtags = (acceptLanguage ?? "")
		.toLowerCase()
		.split(",")
		.map(entry => entry.split(";")[0].trim().split("-")[0]);
	return (
		primarySubtags.map(toSupportedLocale).find(Boolean) ?? fallbackLocale
	);
}

export function localizedLocation(
	url: URL,
	acceptLanguage: string | null
): string | null {
	if (!unprefixedPage.test(url.pathname)) {
		return null;
	}
	return `/${preferredLocale(acceptLanguage)}${url.pathname}${url.search}`;
}

export function notFoundPagePath(
	url: URL,
	acceptLanguage: string | null
): string {
	const locale =
		toSupportedLocale(url.pathname.split("/")[1]) ??
		preferredLocale(acceptLanguage);
	return `/${locale}/404/`;
}
