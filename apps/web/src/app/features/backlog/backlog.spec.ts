import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { environment } from "../../../environments/environment";
import { BacklogService } from "./backlog";

describe("BacklogService", () => {
	const url = `${environment.apiUrl}/users/me/backlog`;
	let service: BacklogService;
	let httpTesting: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(BacklogService);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		httpTesting.verify();
	});

	it("loads the backlog and returns the raw response envelope", () => {
		const body = { data: { backlog: [{ id: "b1" }], total: 1 } };
		let result: unknown;

		service.getMyBacklog().subscribe(r => (result = r));

		const req = httpTesting.expectOne(r => r.url === url);
		expect(req.request.method).toBe("GET");
		expect(req.request.params.keys()).toEqual([]);
		req.flush(body);
		expect(result).toEqual(body);
	});

	it("sends the selected tags as one comma-separated param", () => {
		service.getMyBacklog({ mood_tags: "cozy,short" }).subscribe();

		const req = httpTesting.expectOne(r => r.url === url);
		expect(req.request.params.get("mood_tags")).toBe("cozy,short");
		expect(req.request.params.has("community_tags")).toBe(false);
		req.flush({ data: { backlog: [], total: 0 } });
	});

	it("sends the filters as query params and skips empty ones", () => {
		service
			.getMyBacklog({
				status: "playing",
				min_score: 0,
				undated: true,
				search: "",
				platforms: undefined
			})
			.subscribe();

		const req = httpTesting.expectOne(r => r.url === url);
		expect(req.request.params.get("status")).toBe("playing");
		expect(req.request.params.get("min_score")).toBe("0");
		expect(req.request.params.get("undated")).toBe("true");
		expect(req.request.params.has("search")).toBe(false);
		expect(req.request.params.has("platforms")).toBe(false);
		req.flush({ data: { backlog: [], total: 0 } });
	});

	it("creates an entry and returns the created backlog item", () => {
		const dto = {
			gameId: "g1",
			platformId: "p1",
			score: 4,
			duration: 12
		};
		let result: unknown;

		service.create(dto).subscribe(r => (result = r));

		const req = httpTesting.expectOne(url);
		expect(req.request.method).toBe("POST");
		expect(req.request.body).toEqual(dto);
		req.flush({ data: { backlog: { id: "b1" } } });
		expect(result).toEqual({ id: "b1" });
	});

	it("sends the creation extras in the same request body", () => {
		const dto = {
			gameId: "g1",
			platformId: "p1",
			score: 4,
			duration: 12,
			status: "completed",
			addToQueue: false,
			addToShelf: true,
			moodTags: ["cozy"],
			review: { content: "Great", rating: 4.5 },
			progressNote: "Credits rolled"
		};

		service.create(dto).subscribe();

		const req = httpTesting.expectOne(url);
		expect(req.request.method).toBe("POST");
		expect(req.request.body).toEqual(dto);
		req.flush({ data: { backlog: { id: "b1" } } });
	});

	it("updates an entry and returns the backlog with the queueRemoved flag", () => {
		const data = { backlog: { id: "b1" }, queueRemoved: true };
		let result: unknown;

		service
			.update("b1", { status: "completed", finishedAt: null })
			.subscribe(r => (result = r));

		const req = httpTesting.expectOne(`${url}/b1`);
		expect(req.request.method).toBe("PATCH");
		expect(req.request.body).toEqual({
			status: "completed",
			finishedAt: null
		});
		req.flush({ data });
		expect(result).toEqual(data);
	});

	it("deletes an entry by id", () => {
		service.delete("b1").subscribe();

		const req = httpTesting.expectOne(`${url}/b1`);
		expect(req.request.method).toBe("DELETE");
		req.flush(null);
	});

	it("propagates server errors to the caller", () => {
		const onError = vi.fn();

		service.delete("b1").subscribe({ error: onError });
		httpTesting
			.expectOne(`${url}/b1`)
			.flush(null, { status: 404, statusText: "Not Found" });

		expect(onError.mock.calls[0][0].status).toBe(404);
	});

	it("updates many runs in one bulk request and unwraps the result", () => {
		const result = {
			action: "update",
			succeeded: ["b1"],
			skipped: [{ id: "b2", code: "BACKLOG_NOT_FOUND" }],
			queueRemoved: ["b1"]
		};
		let received: unknown;

		service
			.bulk("update", {
				ids: ["b1", "b2"],
				changes: { status: "playing", startedAt: "2026-11-03" }
			})
			.subscribe(r => (received = r));

		const req = httpTesting.expectOne(r => r.url === `${url}/bulk`);
		expect(req.request.method).toBe("POST");
		expect(req.request.params.get("action")).toBe("update");
		expect(req.request.body).toEqual({
			ids: ["b1", "b2"],
			changes: { status: "playing", startedAt: "2026-11-03" }
		});
		req.flush({ data: result });
		expect(received).toEqual(result);
	});

	it("deletes many runs with action=delete", () => {
		service.bulk("delete", { ids: ["b1"] }).subscribe();

		const req = httpTesting.expectOne(r => r.url === `${url}/bulk`);
		expect(req.request.params.get("action")).toBe("delete");
		expect(req.request.body).toEqual({ ids: ["b1"] });
		req.flush({
			data: { action: "delete", succeeded: ["b1"], skipped: [] }
		});
	});

	it("asks for the compilation prompt of a run and unwraps it", () => {
		const onNext = vi.fn();
		service.getCompilationPrompt("b1").subscribe(onNext);

		const req = httpTesting.expectOne(
			`${environment.apiUrl}/users/me/backlog/b1/compilation-prompt`
		);
		expect(req.request.method).toBe("GET");
		req.flush({ data: { prompt: null } });

		expect(onNext).toHaveBeenCalledWith(null);
	});

	it("creates the summary of a compilation without fields", () => {
		const onNext = vi.fn();
		service.createCompilationSummary("b1").subscribe(onNext);

		const req = httpTesting.expectOne(
			`${environment.apiUrl}/users/me/backlog/b1/compilation-summary`
		);
		expect(req.request.method).toBe("POST");
		expect(req.request.body).toEqual({});
		req.flush({ data: { backlog: { id: "s1" } } });

		expect(onNext).toHaveBeenCalledWith({ id: "s1" });
	});
});
