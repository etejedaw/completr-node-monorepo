import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { environment } from "../../../environments/environment";
import { MoodTagsService } from "./mood-tags";

describe("MoodTagsService", () => {
	const api = environment.apiUrl;
	let service: MoodTagsService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(MoodTagsService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	const me = `${api}/users/me`;

	it("lists my tags", () => {
		let result: unknown;

		service.getMyTags().subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${me}/mood-tags`);
		expect(req.request.method).toBe("GET");
		req.flush({ data: { tags: [{ tag: "cozy", usageCount: 2 }] } });
		expect(result).toEqual([{ tag: "cozy", usageCount: 2 }]);
	});

	it("reads the tags of a game", () => {
		let result: unknown;

		service.getGameTags("g1").subscribe(r => (result = r));

		httpTesting
			.expectOne(`${me}/games/g1/mood-tags`)
			.flush({ data: { tags: ["cozy"] } });
		expect(result).toEqual(["cozy"]);
	});

	it("replaces the tags of a game", () => {
		let result: unknown;

		service
			.replaceGameTags("g1", ["cozy", "short"])
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${me}/games/g1/mood-tags`);
		expect(req.request.method).toBe("PUT");
		expect(req.request.body).toEqual({ tags: ["cozy", "short"] });
		req.flush({ data: { tags: ["cozy", "short"] } });
		expect(result).toEqual(["cozy", "short"]);
	});

	it("renames a tag encoding it in the url and returns the new name and code", () => {
		let result: unknown;

		service
			.updateTag("co op/fun", { newTag: "coop" })
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${me}/mood-tags/co%20op%2Ffun`);
		expect(req.request.method).toBe("PATCH");
		expect(req.request.body).toEqual({ newTag: "coop" });
		req.flush({ data: { tag: "coop", code: "coop" } });
		expect(result).toEqual({ tag: "coop", code: "coop" });
	});

	it("sends the icon and color of a tag and null to clear them", () => {
		service.updateTag("cozy", { icon: "bolt", color: null }).subscribe();

		const req = httpTesting.expectOne(`${me}/mood-tags/cozy`);
		expect(req.request.method).toBe("PATCH");
		expect(req.request.body).toEqual({ icon: "bolt", color: null });
		req.flush({ data: { tag: "cozy" } });
	});

	it("creates a tag with its icon and color", () => {
		let result: unknown;

		service
			.createTag({ tag: "cozy", icon: "star", color: "rose" })
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${me}/mood-tags`);
		expect(req.request.body).toEqual({
			tag: "cozy",
			icon: "star",
			color: "rose"
		});
		req.flush({
			data: {
				tag: "cozy",
				description: null,
				icon: "star",
				color: "rose"
			}
		});
		expect(result).toEqual({
			tag: "cozy",
			description: null,
			icon: "star",
			color: "rose"
		});
	});

	it("deletes a tag encoding it in the url", () => {
		service.deleteTag("a b").subscribe();

		const req = httpTesting.expectOne(`${me}/mood-tags/a%20b`);
		expect(req.request.method).toBe("DELETE");
		req.flush(null);
	});

	it("creates a tag and returns tag with description", () => {
		let result: unknown;

		service
			.createTag({ tag: "cozy", description: "Relaxing" })
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${me}/mood-tags`);
		expect(req.request.method).toBe("POST");
		expect(req.request.body).toEqual({
			tag: "cozy",
			description: "Relaxing"
		});
		req.flush({ data: { tag: "cozy", description: "Relaxing" } });
		expect(result).toEqual({ tag: "cozy", description: "Relaxing" });
	});

	it("adds games to a tag encoding its name and returns what happened to each one", () => {
		let result: unknown;
		const outcome = {
			tag: "co op/fun",
			code: "co-op-fun",
			usageCount: 3,
			added: ["g1"],
			alreadyTagged: ["g2"],
			skipped: []
		};

		service
			.addGamesToTag("co op/fun", ["g1", "g2"])
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(
			`${me}/mood-tags/co%20op%2Ffun/games`
		);
		expect(req.request.method).toBe("POST");
		expect(req.request.body).toEqual({ gameIds: ["g1", "g2"] });
		req.flush({ data: outcome });
		expect(result).toEqual(outcome);
	});

	it("replaces my favorite tags keeping their order", () => {
		let result: unknown;

		service
			.replaceFavoriteTags(["short", "cozy"])
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${me}/mood-tags/favorites`);
		expect(req.request.method).toBe("PUT");
		expect(req.request.body).toEqual({ tags: ["short", "cozy"] });
		req.flush({ data: { tags: ["short", "cozy"] } });
		expect(result).toEqual(["short", "cozy"]);
	});

	it("reads the community tags of a game", () => {
		let result: unknown;

		service.getCommunityTags("g1").subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${api}/games/g1/tags`);
		expect(req.request.method).toBe("GET");
		req.flush({
			data: { tags: [{ tag: "cozy", players: 3, mine: true }] }
		});
		expect(result).toEqual([{ tag: "cozy", players: 3, mine: true }]);
	});

	it("asks for the popular tags with a limit", () => {
		let result: unknown;

		service.getPopularTags(5).subscribe(r => (result = r));

		const req = httpTesting.expectOne(r => r.url === `${api}/tags/popular`);
		expect(req.request.params.get("limit")).toBe("5");
		req.flush({ data: { tags: [{ tag: "cozy", games: 2, players: 4 }] } });
		expect(result).toEqual([{ tag: "cozy", games: 2, players: 4 }]);
	});

	it("searches tags sending the text and the limit as params", () => {
		service.searchTags("co op&x").subscribe();

		const req = httpTesting.expectOne(r => r.url === `${api}/tags/search`);
		expect(req.request.params.get("search")).toBe("co op&x");
		expect(req.request.params.get("limit")).toBe("10");
		req.flush({ data: { tags: [] } });
	});

	it("pages my games of a tag by its exact name", () => {
		let result: unknown;

		service
			.getMyTagGames("co op/fun 🎲", { limit: 24, offset: 24 })
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(
			r =>
				r.url ===
				`${api}/users/me/mood-tags/${encodeURIComponent("co op/fun 🎲")}/games`
		);
		expect(req.request.method).toBe("GET");
		expect(req.request.params.get("limit")).toBe("24");
		expect(req.request.params.get("offset")).toBe("24");
		const page = {
			tag: "co op/fun 🎲",
			code: "co-op-fun",
			total: 25,
			games: []
		};
		req.flush({ data: page });
		expect(result).toEqual(page);
	});

	it("pages the games of a tag encoding the tag in the url", () => {
		let result: unknown;

		service
			.getTagGames("co op/fun", { limit: 24, offset: 48 })
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(
			r => r.url === `${api}/tags/co%20op%2Ffun/games`
		);
		expect(req.request.params.get("limit")).toBe("24");
		expect(req.request.params.get("offset")).toBe("48");
		req.flush({ data: { tag: "co op/fun", total: 0, games: [] } });
		expect(result).toEqual({ tag: "co op/fun", total: 0, games: [] });
	});
});
