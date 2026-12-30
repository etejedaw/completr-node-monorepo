import { HttpHeaders, provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { environment } from "../../../environments/environment";
import { ExportService } from "./export";
import { LibraryImportsService } from "./library-imports";

const BASE = `${environment.apiUrl}/users/me/library-imports`;
const FILE = new File(["game,id\nCeleste,504230"], "library.csv");
const UPLOAD = { file: FILE, type: "library", isPublic: true } as const;

describe("LibraryImportsService", () => {
	let service: LibraryImportsService;
	let http: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		service = TestBed.inject(LibraryImportsService);
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => http.verify());

	it.each([true, false])(
		"uploads the raw CSV with is_public=%s",
		isPublic => {
			const received = vi.fn();
			service
				.upload({ file: FILE, type: "wishlist", isPublic })
				.subscribe(received);

			const req = http.expectOne(request => request.url === BASE);
			expect(req.request.method).toBe("POST");
			expect(req.request.body).toBe(FILE);
			expect(req.request.headers.get("Content-Type")).toBe("text/csv");
			expect(req.request.params.get("type")).toBe("wishlist");
			expect(req.request.params.get("is_public")).toBe(String(isPublic));
			req.flush({ data: { import: { id: "i1" } } });

			expect(received).toHaveBeenCalledWith({ id: "i1" });
		}
	);

	it("shares one upload and keeps it alive when nobody listens anymore", () => {
		const received = vi.fn();
		service.upload(UPLOAD).subscribe().unsubscribe();
		service.upload(UPLOAD).subscribe(received);

		const req = http.expectOne(request => request.url === BASE);
		expect(req.cancelled).toBe(false);
		req.flush({ data: { import: { id: "i1" } } });

		expect(received).toHaveBeenCalledTimes(1);
		expect(service.pendingUpload()).toBeNull();
	});

	it("allows another upload after one fails", () => {
		const failed = vi.fn();
		service.upload(UPLOAD).subscribe({ error: failed });
		http.expectOne(request => request.url === BASE).flush(null, {
			status: 500,
			statusText: "Server Error"
		});
		expect(failed).toHaveBeenCalledTimes(1);

		service.upload(UPLOAD).subscribe();
		http.expectOne(request => request.url === BASE).flush({
			data: { import: { id: "i2" } }
		});
	});

	it("reads the latest import with the shelf usage", () => {
		const received = vi.fn();
		service.latest().subscribe(received);
		const data = {
			import: null,
			shelf: { used: 3, limit: 50 },
			wishlist: { used: 1, limit: 20 }
		};
		http.expectOne(`${BASE}/latest`).flush({ data });

		expect(received).toHaveBeenCalledWith(data);
	});

	it("reads a page of the history and a single import", () => {
		const received = vi.fn();
		service.list({ limit: 10, offset: 20 }).subscribe(received);
		const list = http.expectOne(request => request.url === BASE);
		expect(list.request.method).toBe("GET");
		expect(list.request.params.toString()).toBe("limit=10&offset=20");
		list.flush({ data: { imports: [], total: 20 } });

		service.find("../x").subscribe(received);
		http.expectOne(`${BASE}/..%2Fx`).flush({ data: { import: "found" } });

		expect(received.mock.calls.flat()).toEqual([
			{ imports: [], total: 20 },
			"found"
		]);
	});

	it("asks for one result at a time and leaves it out when there is no filter", () => {
		service
			.rows("i 1", { result: "not_found", limit: 25, offset: 50 })
			.subscribe();
		const filtered = http.expectOne(
			request => request.url === `${BASE}/i%201/rows`
		);
		expect(filtered.request.params.toString()).toBe(
			"result=not_found&limit=25&offset=50"
		);
		filtered.flush({ data: { rows: [], total: 0 } });

		service.rows("i1", { result: null, limit: 25, offset: 0 }).subscribe();
		const all = http.expectOne(
			request => request.url === `${BASE}/i1/rows`
		);
		expect(all.request.params.has("result")).toBe(false);
		all.flush({ data: { rows: [], total: 0 } });
	});

	it("retries, undoes, resolves and reads candidates and suggestions", () => {
		const received = vi.fn();

		service.retry("i1").subscribe(received);
		http.expectOne({ method: "POST", url: `${BASE}/i1/retry` }).flush({
			data: { import: "retried" }
		});
		service.undo("i1").subscribe(received);
		http.expectOne({ method: "POST", url: `${BASE}/i1/undo` }).flush({
			data: "undone"
		});
		service.resolve("i1", "r1", "g1").subscribe(received);
		const resolve = http.expectOne({
			method: "POST",
			url: `${BASE}/i1/rows/r1/resolve`
		});
		expect(resolve.request.body).toEqual({ gameId: "g1" });
		resolve.flush({ data: "resolved" });
		service.candidates("i1", "r1").subscribe(received);
		http.expectOne(`${BASE}/i1/rows/r1/candidates`).flush({
			data: { games: "candidates" }
		});
		service.suggestions("i1").subscribe(received);
		http.expectOne(`${BASE}/i1/suggestions`).flush({
			data: { games: "suggestions" }
		});

		expect(received.mock.calls.flat()).toEqual([
			"retried",
			"undone",
			"resolved",
			"candidates",
			"suggestions"
		]);
	});

	it("downloads the log as CSV with the name the API gives", () => {
		const saveFile = vi
			.spyOn(TestBed.inject(ExportService), "saveFile")
			.mockImplementation(() => undefined);
		service.downloadLog("i1").subscribe();

		const req = http.expectOne(`${BASE}/i1/rows/export`);
		expect(req.request.headers.get("Accept")).toBe("text/csv");
		req.flush(new Blob(["x"]), {
			headers: new HttpHeaders({
				"Content-Disposition": 'attachment; filename="log.csv"'
			})
		});

		expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), "log.csv");
		saveFile.mockRestore();
	});
});
