import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { PublicProfileService } from "./public-profile.service";

describe("PublicProfileService", () => {
	let service: PublicProfileService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(PublicProfileService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => httpTesting.verify());

	it("unwraps the profile of the requested player", () => {
		let result: unknown;
		service.getProfile("ada").subscribe(profile => (result = profile));

		const request = httpTesting.expectOne(req =>
			req.url.endsWith("/users/ada")
		);
		expect(request.request.method).toBe("GET");
		request.flush({ data: { followerCount: 3 } });

		expect(result).toEqual({ followerCount: 3 });
	});

	it("propagates a missing player as an error with its status", () => {
		let status: number | undefined;
		service
			.getProfile("ghost")
			.subscribe({ error: error => (status = error.status) });

		httpTesting
			.expectOne(req => req.url.endsWith("/users/ghost"))
			.flush(
				{ type: "USER_NOT_FOUND" },
				{ status: 404, statusText: "Not Found" }
			);

		expect(status).toBe(404);
	});

	it("unwraps the favorite tags of the requested player in order", () => {
		let result: unknown;
		service.getFavoriteTags("ada").subscribe(tags => (result = tags));

		const request = httpTesting.expectOne(req =>
			req.url.endsWith("/users/ada/tags")
		);
		expect(request.request.method).toBe("GET");
		request.flush({
			data: {
				tags: [
					{ tag: "relaxing", description: null },
					{ tag: "co-op", description: "With friends" }
				]
			}
		});

		expect(result).toEqual([
			{ tag: "relaxing", description: null },
			{ tag: "co-op", description: "With friends" }
		]);
	});

	it("escapes a username with reserved characters in the tags URL", () => {
		service.getFavoriteTags("ada/../admin").subscribe();

		httpTesting
			.expectOne(req => req.url.endsWith("/users/ada%2F..%2Fadmin/tags"))
			.flush({ data: { tags: [] } });
	});

	it("asks for a page of a favorite tag escaping the username and the code", () => {
		let result: unknown;
		service
			.getTagGames("ada", "a/b", { limit: 24, offset: 0 })
			.subscribe(page => (result = page));

		const request = httpTesting.expectOne(req =>
			req.url.endsWith("/users/ada/tags/a%2Fb/games")
		);
		expect(request.request.method).toBe("GET");
		expect(request.request.params.get("limit")).toBe("24");
		expect(request.request.params.get("offset")).toBe("0");
		request.flush({ data: { tag: "a/b", total: 0, games: [] } });

		expect(result).toEqual({ tag: "a/b", total: 0, games: [] });
	});
});
