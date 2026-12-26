import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	localizedLocation,
	notFoundPagePath,
	preferredLocale
} from "../worker/locale-routing.ts";

const urlOf = (path: string) => new URL(path, "https://landing.test");

describe("preferredLocale", () => {
	const cases: [string | null, string][] = [
		["es-CL,es;q=0.9,en;q=0.8", "es"],
		["en-US,en;q=0.9,es;q=0.8", "en"],
		["fr-FR, en-US;q=0.8, es;q=0.5", "en"],
		["ES", "es"],
		["est,es;q=0.5", "es"],
		["fr", "en"],
		["", "en"],
		[",,;;=garbage", "en"],
		[null, "en"]
	];
	for (const [header, expected] of cases) {
		it(`resolves ${JSON.stringify(header)} to ${expected}`, () => {
			assert.equal(preferredLocale(header), expected);
		});
	}
});

describe("localizedLocation", () => {
	it("prefixes the root and the legacy pages, keeping the query", () => {
		assert.equal(localizedLocation(urlOf("/"), "es"), "/es/");
		assert.equal(localizedLocation(urlOf("/?ref=a"), "en"), "/en/?ref=a");
		assert.equal(localizedLocation(urlOf("/privacy"), "es"), "/es/privacy");
		assert.equal(
			localizedLocation(urlOf("/changelog/2/?x=1"), "es"),
			"/es/changelog/2/?x=1"
		);
	});

	it("ignores any other path", () => {
		for (const path of ["/es/", "/privacyx", "/changelog.json", "/nope"]) {
			assert.equal(localizedLocation(urlOf(path), "es"), null);
		}
	});
});

describe("notFoundPagePath", () => {
	it("prefers the locale of the path over the header", () => {
		assert.equal(notFoundPagePath(urlOf("/en/nope"), "es"), "/en/404/");
	});

	it("falls back to the header without a locale prefix", () => {
		assert.equal(notFoundPagePath(urlOf("/nope"), "es"), "/es/404/");
		assert.equal(notFoundPagePath(urlOf("/esnope"), null), "/en/404/");
	});
});
