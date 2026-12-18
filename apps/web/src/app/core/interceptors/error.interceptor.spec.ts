import {
	HttpClient,
	HttpContext,
	HttpErrorResponse,
	provideHttpClient,
	withInterceptors
} from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Subject } from "rxjs";

import {
	SUPPRESS_CONFLICT_TOAST,
	SUPPRESS_RATE_LIMIT_TOAST,
	SUPPRESS_VALIDATION_TOAST
} from "../../shared/utils/validation-errors";
import { AuthService } from "../services/auth";
import { ToastService } from "../services/toast";
import { errorInterceptor } from "./error.interceptor";

describe("errorInterceptor", () => {
	let http: HttpClient;
	let httpTesting: HttpTestingController;
	let token: string | null;
	let refresh$: Subject<unknown>;
	const auth = {
		token: () => token,
		refresh: vi.fn(),
		clearSession: vi.fn()
	};
	const toast = { warning: vi.fn(), premium: vi.fn() };

	beforeEach(() => {
		token = "old-token";
		refresh$ = new Subject();
		auth.refresh.mockReset().mockReturnValue(refresh$);
		auth.clearSession.mockReset();
		toast.warning.mockReset();
		toast.premium.mockReset();
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(withInterceptors([errorInterceptor])),
				provideHttpClientTesting(),
				{ provide: AuthService, useValue: auth },
				{ provide: ToastService, useValue: toast }
			]
		});
		http = TestBed.inject(HttpClient);
		httpTesting = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		refresh$.complete();
		httpTesting.verify();
	});

	function failWith(
		status: number,
		body: object | null = null,
		context?: HttpContext
	) {
		const onError = vi.fn<(error: HttpErrorResponse) => void>();
		http.get("/api/thing", { context }).subscribe({ error: onError });
		httpTesting
			.expectOne("/api/thing")
			.flush(body, { status, statusText: "err" });
		return onError;
	}

	it("lets successful responses through untouched", () => {
		const onNext = vi.fn();

		http.get("/api/thing").subscribe(onNext);
		httpTesting.expectOne("/api/thing").flush({ ok: true });

		expect(onNext).toHaveBeenCalledWith({ ok: true });
		expect(toast.warning).not.toHaveBeenCalled();
	});

	it("warns with the problem detail on a 409 and rethrows", () => {
		const onError = failWith(409, { detail: "Already in backlog" });

		expect(toast.warning).toHaveBeenCalledWith("Already in backlog");
		expect(onError.mock.calls[0][0].status).toBe(409);
	});

	it("falls back to the title and then to a generic message on a 409", () => {
		failWith(409, { title: "Conflict title" });
		failWith(409, {});

		expect(toast.warning).toHaveBeenNthCalledWith(1, "Conflict title");
		expect(toast.warning).toHaveBeenNthCalledWith(
			2,
			"This action was already performed. Please refresh and try again."
		);
	});

	it("prefers the admin message for a known catalog code on a 409", () => {
		failWith(409, {
			type: "GAME_IN_USE",
			title: "Game is referenced by other games or backlogs and cannot be deleted"
		});
		failWith(409, { type: "GENRE_IN_USE", detail: "Genre in use" });

		expect(toast.warning).toHaveBeenNthCalledWith(
			1,
			"This game can't be deleted because users have data on it (backlog, lists, reviews, etc.) or it has variants or DLC. Deactivate it instead to hide it without losing data."
		);
		expect(toast.warning).toHaveBeenNthCalledWith(
			2,
			"This genre is assigned to at least one game. Remove it from those games before deleting it."
		);
	});

	it("shows a premium toast with the plan limit message on a 402", () => {
		const onError = failWith(402, { type: "LIST_LIMIT_REACHED" });

		expect(toast.premium).toHaveBeenCalledWith(
			"Free plan limit",
			expect.stringContaining("free limit for lists"),
			6000
		);
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it("shows no toast on a 402 with an unknown limit type", () => {
		const onError = failWith(402, { type: "SOMETHING_ELSE" });

		expect(toast.premium).not.toHaveBeenCalled();
		expect(onError).toHaveBeenCalledTimes(1);
	});

	function failWithBlob(status: number, text: string) {
		const onError = vi.fn<(error: HttpErrorResponse) => void>();
		http.get("/api/file", { responseType: "blob" }).subscribe({
			error: onError
		});
		httpTesting
			.expectOne("/api/file")
			.flush(new Blob([text], { type: "application/json" }), {
				status,
				statusText: "err"
			});
		return onError;
	}

	it("parses a blob error body as JSON before showing the plan limit toast", async () => {
		const onError = failWithBlob(
			402,
			JSON.stringify({ type: "EXPORT_FORMAT_PREMIUM" })
		);

		await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
		expect(onError.mock.calls[0][0].status).toBe(402);
		expect(onError.mock.calls[0][0].error).toEqual({
			type: "EXPORT_FORMAT_PREMIUM"
		});
		expect(toast.premium).toHaveBeenCalledWith(
			"Free plan limit",
			expect.stringContaining("JSON export is a Premium perk"),
			6000
		);
	});

	it("keeps a blob error body that is not JSON as text", async () => {
		const onError = failWithBlob(404, "Not found");

		await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
		expect(onError.mock.calls[0][0].error).toBe("Not found");
		expect(toast.premium).not.toHaveBeenCalled();
	});

	it("warns about rate limiting on a 429", () => {
		const onError = failWith(429);

		expect(toast.warning).toHaveBeenCalledWith(
			"Too many requests. Please wait a moment and try again."
		);
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it("skips the 429 toast when the request suppresses it", () => {
		const context = new HttpContext().set(SUPPRESS_RATE_LIMIT_TOAST, true);
		const onError = vi.fn();
		http.get("/api/limited", { context }).subscribe({ error: onError });
		httpTesting
			.expectOne("/api/limited")
			.flush(null, { status: 429, statusText: "err" });

		expect(toast.warning).not.toHaveBeenCalled();
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it("summarizes server validation issues on a 422", () => {
		failWith(422, {
			type: "COMMON_SCHEMA_INVALID",
			issues: [
				{ path: "a", code: "x", message: "A is required" },
				{ path: "b", code: "y", message: "B is too short" }
			]
		});

		expect(toast.warning).toHaveBeenCalledWith(
			"A is required · B is too short"
		);
	});

	it("skips the 422 toast when the request suppresses it", () => {
		const context = new HttpContext().set(SUPPRESS_VALIDATION_TOAST, true);

		const onError = failWith(
			422,
			{
				type: "COMMON_SCHEMA_INVALID",
				issues: [{ path: "a", code: "x", message: "A is required" }]
			},
			context
		);

		expect(toast.warning).not.toHaveBeenCalled();
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it("skips the 409 toast when the request suppresses it and still rethrows", () => {
		const context = new HttpContext().set(SUPPRESS_CONFLICT_TOAST, true);

		const onError = failWith(409, { detail: "Code already used" }, context);

		expect(toast.warning).not.toHaveBeenCalled();
		expect(onError).toHaveBeenCalledTimes(1);
		expect(onError.mock.calls[0][0].status).toBe(409);
	});

	it("keeps the 409 toast when only validation toasts are suppressed", () => {
		const context = new HttpContext().set(SUPPRESS_VALIDATION_TOAST, true);

		failWith(409, { detail: "Code already used" }, context);

		expect(toast.warning).toHaveBeenCalledWith("Code already used");
	});

	it("skips the 422 toast when the body has no validation issues", () => {
		failWith(422, { type: "OTHER" });

		expect(toast.warning).not.toHaveBeenCalled();
	});

	it("rethrows other statuses without toasts or refresh", () => {
		const onError = failWith(500);

		expect(onError.mock.calls[0][0].status).toBe(500);
		expect(toast.warning).not.toHaveBeenCalled();
		expect(auth.refresh).not.toHaveBeenCalled();
	});

	it.each(["/auth/login", "/auth/refresh"])(
		"does not refresh when %s itself returns 401",
		path => {
			const onError = vi.fn();

			http.post(`/api${path}`, {}).subscribe({ error: onError });
			httpTesting
				.expectOne(`/api${path}`)
				.flush(null, { status: 401, statusText: "Unauthorized" });

			expect(auth.refresh).not.toHaveBeenCalled();
			expect(onError).toHaveBeenCalledTimes(1);
		}
	);

	it("refreshes the session on a 401 and retries with the new token", () => {
		const onNext = vi.fn();

		http.get("/api/thing").subscribe(onNext);
		httpTesting
			.expectOne("/api/thing")
			.flush(null, { status: 401, statusText: "Unauthorized" });
		expect(auth.refresh).toHaveBeenCalledTimes(1);

		token = "new-token";
		refresh$.next({});
		refresh$.complete();

		const retry = httpTesting.expectOne("/api/thing");
		expect(retry.request.headers.get("Authorization")).toBe(
			"Bearer new-token"
		);
		retry.flush({ ok: true });
		expect(onNext).toHaveBeenCalledWith({ ok: true });
		expect(auth.clearSession).not.toHaveBeenCalled();
	});

	it("clears the session and rethrows when the refresh fails", () => {
		const onError = vi.fn();

		http.get("/api/thing").subscribe({ error: onError });
		httpTesting
			.expectOne("/api/thing")
			.flush(null, { status: 401, statusText: "Unauthorized" });

		refresh$.error(new Error("refresh failed"));

		expect(auth.clearSession).toHaveBeenCalledTimes(1);
		expect(onError).toHaveBeenCalledTimes(1);
	});

	it("refreshes once for concurrent 401s and retries both requests", () => {
		const onFirst = vi.fn();
		const onSecond = vi.fn();

		http.get("/api/first").subscribe(onFirst);
		http.get("/api/second").subscribe(onSecond);
		httpTesting
			.expectOne("/api/first")
			.flush(null, { status: 401, statusText: "Unauthorized" });
		httpTesting
			.expectOne("/api/second")
			.flush(null, { status: 401, statusText: "Unauthorized" });
		expect(auth.refresh).toHaveBeenCalledTimes(1);

		token = "fresh";
		refresh$.next({});
		refresh$.complete();

		const retries = ["/api/first", "/api/second"].map(url =>
			httpTesting.expectOne(url)
		);
		retries.forEach(retry => {
			expect(retry.request.headers.get("Authorization")).toBe(
				"Bearer fresh"
			);
			retry.flush({});
		});
		expect(onFirst).toHaveBeenCalledTimes(1);
		expect(onSecond).toHaveBeenCalledTimes(1);
	});

	it("errors every request queued behind a refresh that fails", () => {
		const onFirst = vi.fn<(error: HttpErrorResponse) => void>();
		const onSecond = vi.fn<(error: HttpErrorResponse) => void>();

		http.get("/api/first").subscribe({ error: onFirst });
		http.get("/api/second").subscribe({ error: onSecond });
		httpTesting
			.expectOne("/api/first")
			.flush(null, { status: 401, statusText: "Unauthorized" });
		httpTesting
			.expectOne("/api/second")
			.flush(null, { status: 401, statusText: "Unauthorized" });

		refresh$.error(new Error("refresh failed"));

		expect(onFirst).toHaveBeenCalledTimes(1);
		expect(onSecond).toHaveBeenCalledTimes(1);
		expect(onSecond.mock.calls[0][0].status).toBe(401);
		expect(auth.clearSession).toHaveBeenCalledTimes(1);
	});

	it("tries to refresh again on the next 401 after a failed refresh", () => {
		http.get("/api/first").subscribe({ error: vi.fn() });
		httpTesting
			.expectOne("/api/first")
			.flush(null, { status: 401, statusText: "Unauthorized" });
		refresh$.error(new Error("refresh failed"));
		expect(auth.refresh).toHaveBeenCalledTimes(1);

		refresh$ = new Subject();
		auth.refresh.mockReturnValue(refresh$);
		http.get("/api/second").subscribe({ error: vi.fn() });
		httpTesting
			.expectOne("/api/second")
			.flush(null, { status: 401, statusText: "Unauthorized" });

		expect(auth.refresh).toHaveBeenCalledTimes(2);
	});
	describe("when the request that started the refresh goes away", () => {
		function unauthorized(url: string) {
			const onNext = vi.fn();
			const onError = vi.fn<(error: HttpErrorResponse) => void>();
			const subscription = http
				.get(url)
				.subscribe({ next: onNext, error: onError });
			httpTesting
				.expectOne(url)
				.flush(null, { status: 401, statusText: "Unauthorized" });
			return { onNext, onError, subscription };
		}

		function finishRefreshWith(nextToken: string | null) {
			token = nextToken;
			refresh$.next({});
			refresh$.complete();
		}

		it("still retries the requests waiting behind it", () => {
			const leader = unauthorized("/api/typeahead");
			const follower = unauthorized("/api/profile");

			leader.subscription.unsubscribe();
			finishRefreshWith("fresh");

			const retry = httpTesting.expectOne("/api/profile");
			expect(retry.request.headers.get("Authorization")).toBe(
				"Bearer fresh"
			);
			retry.flush({ ok: true });
			expect(follower.onNext).toHaveBeenCalledWith({ ok: true });
			httpTesting.expectNone("/api/typeahead");
			expect(leader.onNext).not.toHaveBeenCalled();
			expect(auth.refresh).toHaveBeenCalledTimes(1);
		});

		it("keeps the refresh running even when every request is cancelled", () => {
			const first = unauthorized("/api/first");
			const second = unauthorized("/api/second");

			first.subscription.unsubscribe();
			second.subscription.unsubscribe();

			expect(refresh$.observed).toBe(true);
			finishRefreshWith("fresh");
			httpTesting.expectNone("/api/first");
			httpTesting.expectNone("/api/second");
			expect(auth.clearSession).not.toHaveBeenCalled();
		});

		it("lets a 401 that arrives after the cancellation join the same refresh", () => {
			const leader = unauthorized("/api/first");
			leader.subscription.unsubscribe();
			const late = unauthorized("/api/late");

			expect(auth.refresh).toHaveBeenCalledTimes(1);
			finishRefreshWith("fresh");

			httpTesting.expectOne("/api/late").flush({ id: "late" });
			expect(late.onNext).toHaveBeenCalledWith({ id: "late" });
		});

		it("starts a new refresh on the next 401 once the shared one finished", () => {
			const leader = unauthorized("/api/first");
			leader.subscription.unsubscribe();
			finishRefreshWith("fresh");

			refresh$ = new Subject();
			auth.refresh.mockReturnValue(refresh$);
			const next = unauthorized("/api/second");

			expect(auth.refresh).toHaveBeenCalledTimes(2);
			finishRefreshWith("fresher");
			const retry = httpTesting.expectOne("/api/second");
			expect(retry.request.headers.get("Authorization")).toBe(
				"Bearer fresher"
			);
			retry.flush({});
			expect(next.onNext).toHaveBeenCalledTimes(1);
		});

		it("errors the waiting requests and clears the session once when the refresh is rejected", () => {
			const leader = unauthorized("/api/first");
			const follower = unauthorized("/api/second");
			leader.subscription.unsubscribe();

			refresh$.error(
				new HttpErrorResponse({ status: 401, statusText: "err" })
			);

			expect(follower.onError).toHaveBeenCalledTimes(1);
			expect(follower.onError.mock.calls[0][0].status).toBe(401);
			expect(leader.onError).not.toHaveBeenCalled();
			expect(auth.clearSession).toHaveBeenCalledTimes(1);
		});

		it("keeps the session for the waiting requests when the refresh hits a network error", () => {
			const leader = unauthorized("/api/first");
			const follower = unauthorized("/api/second");
			leader.subscription.unsubscribe();

			refresh$.error(
				new HttpErrorResponse({ status: 0, statusText: "offline" })
			);

			expect(follower.onError).toHaveBeenCalledTimes(1);
			expect(auth.clearSession).not.toHaveBeenCalled();
		});

		it("retries many concurrent requests whose responses arrive out of order", () => {
			const urls = ["/api/a", "/api/b", "/api/c", "/api/d"];
			const requests = urls.map(unauthorized);
			requests[0].subscription.unsubscribe();
			requests[2].subscription.unsubscribe();

			finishRefreshWith("fresh");

			httpTesting.expectNone("/api/a");
			httpTesting.expectNone("/api/c");
			httpTesting.expectOne("/api/d").flush({ id: "d" });
			httpTesting.expectOne("/api/b").flush({ id: "b" });
			expect(requests[1].onNext).toHaveBeenCalledWith({ id: "b" });
			expect(requests[3].onNext).toHaveBeenCalledWith({ id: "d" });
			expect(auth.refresh).toHaveBeenCalledTimes(1);
		});
	});

	describe("when the refresh succeeds but leaves no token behind", () => {
		it("treats it as a failed refresh instead of retrying with a null token", () => {
			const onFirst = vi.fn<(error: HttpErrorResponse) => void>();
			const onSecond = vi.fn<(error: HttpErrorResponse) => void>();
			http.get("/api/first").subscribe({ error: onFirst });
			http.get("/api/second").subscribe({ error: onSecond });
			httpTesting
				.expectOne("/api/first")
				.flush(null, { status: 401, statusText: "Unauthorized" });
			httpTesting
				.expectOne("/api/second")
				.flush(null, { status: 401, statusText: "Unauthorized" });

			token = null;
			refresh$.next({});
			refresh$.complete();

			httpTesting.expectNone("/api/first");
			httpTesting.expectNone("/api/second");
			expect(onFirst.mock.calls[0][0].status).toBe(401);
			expect(onSecond.mock.calls[0][0].status).toBe(401);
			expect(auth.clearSession).toHaveBeenCalledTimes(1);
		});
	});

	describe("when the refresh itself fails", () => {
		function startUnauthorized(url = "/api/thing") {
			const onError = vi.fn<(error: HttpErrorResponse) => void>();
			const onNext = vi.fn();
			http.get(url).subscribe({ next: onNext, error: onError });
			httpTesting
				.expectOne(url)
				.flush(null, { status: 401, statusText: "Unauthorized" });
			return { onError, onNext };
		}

		function refreshFailsWith(status: number) {
			refresh$.error(
				new HttpErrorResponse({ status, statusText: "err" })
			);
		}

		it.each([500, 503, 429, 0])(
			"keeps the session when the refresh answers %i",
			status => {
				const { onError } = startUnauthorized();
				refreshFailsWith(status);

				expect(auth.clearSession).not.toHaveBeenCalled();
				expect(onError).toHaveBeenCalledTimes(1);
				expect(onError.mock.calls[0][0].status).toBe(status);
			}
		);

		it.each([401, 403])(
			"clears the session when the refresh is rejected with %i",
			status => {
				const { onError } = startUnauthorized();
				refreshFailsWith(status);

				expect(auth.clearSession).toHaveBeenCalledTimes(1);
				expect(onError).toHaveBeenCalledTimes(1);
			}
		);

		it("keeps the session for queued requests when the refresh answers 500", () => {
			const first = startUnauthorized("/api/first");
			const second = startUnauthorized("/api/second");
			refreshFailsWith(500);

			expect(auth.clearSession).not.toHaveBeenCalled();
			expect(first.onError).toHaveBeenCalledTimes(1);
			expect(second.onError).toHaveBeenCalledTimes(1);
		});

		it("retries with the token another tab stored when the refresh is rejected", () => {
			const { onNext, onError } = startUnauthorized();
			token = "token-from-other-tab";
			refreshFailsWith(401);

			const retry = httpTesting.expectOne("/api/thing");
			expect(retry.request.headers.get("Authorization")).toBe(
				"Bearer token-from-other-tab"
			);
			retry.flush({ ok: true });
			expect(onNext).toHaveBeenCalledWith({ ok: true });
			expect(onError).not.toHaveBeenCalled();
			expect(auth.clearSession).not.toHaveBeenCalled();
		});

		it("does not clear the session when the retry after a good refresh fails with 500", () => {
			const { onError } = startUnauthorized();
			token = "fresh";
			refresh$.next({});
			refresh$.complete();

			httpTesting
				.expectOne("/api/thing")
				.flush(null, { status: 500, statusText: "err" });

			expect(auth.clearSession).not.toHaveBeenCalled();
			expect(onError.mock.calls[0][0].status).toBe(500);
		});

		it("lets a request that fails while the refresh is pending ride the same refresh", () => {
			const first = startUnauthorized("/api/first");
			const second = startUnauthorized("/api/second");
			expect(auth.refresh).toHaveBeenCalledTimes(1);

			token = "fresh";
			refresh$.next({});
			refresh$.complete();
			httpTesting.expectOne("/api/second").flush({ id: 2 });
			httpTesting.expectOne("/api/first").flush({ id: 1 });

			expect(first.onNext).toHaveBeenCalledWith({ id: 1 });
			expect(second.onNext).toHaveBeenCalledWith({ id: 2 });
			expect(auth.clearSession).not.toHaveBeenCalled();
		});

		it("rethrows a 404 problem detail untouched, with no toast and no refresh", () => {
			const onError = failWith(404, {
				type: "BACKLOG_NOT_FOUND",
				status: 404
			});

			expect(onError.mock.calls[0][0].error.type).toBe(
				"BACKLOG_NOT_FOUND"
			);
			expect(auth.refresh).not.toHaveBeenCalled();
			expect(toast.warning).not.toHaveBeenCalled();
		});

		it("rethrows a 503 source-unavailable problem detail untouched", () => {
			const onError = failWith(503, {
				type: "COMMON_SOURCE_UNAVAILABLE",
				status: 503
			});

			expect(onError.mock.calls[0][0].status).toBe(503);
			expect(auth.clearSession).not.toHaveBeenCalled();
		});
	});
});
