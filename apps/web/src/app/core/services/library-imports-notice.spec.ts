import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";

import { type LibraryImport } from "../models";
import { AuthService } from "./auth";
import { LibraryImportsNoticeService } from "./library-imports-notice";

const ADA_KEY = "completr.import-notice.ada";

function queued(id: string) {
	return { id } as LibraryImport;
}

describe("LibraryImportsNoticeService", () => {
	const user = signal<{ id: string } | null>(null);
	let notice: LibraryImportsNoticeService;

	beforeEach(() => {
		localStorage.clear();
		user.set({ id: "ada" });
		TestBed.configureTestingModule({
			providers: [{ provide: AuthService, useValue: { user } }]
		});
		notice = TestBed.inject(LibraryImportsNoticeService);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it("remembers a queued import until it is forgotten", () => {
		notice.rememberWhenQueued(of(queued("i1"))).subscribe();
		expect(notice.isPending("i1")).toBe(true);
		expect(notice.isPending("i2")).toBe(false);

		notice.forget("i1");
		notice.forget("i1");

		expect(notice.isPending("i1")).toBe(false);
		expect(localStorage.getItem(ADA_KEY)).toBeNull();
	});

	it("does not remember a request that failed", () => {
		notice
			.rememberWhenQueued(throwError(() => new Error("offline")))
			.subscribe({ error: () => undefined });

		expect(localStorage.length).toBe(0);
	});

	it("keeps a newer import when an old notice is dismissed in another tab", () => {
		localStorage.setItem(ADA_KEY, "i2");

		notice.forget("i1");

		expect(notice.isPending("i2")).toBe(true);
	});

	it("keeps each user's import apart, even when the session changes during the upload", () => {
		const upload = new Subject<LibraryImport>();
		notice.rememberWhenQueued(upload).subscribe();

		user.set({ id: "grace" });
		upload.next(queued("i1"));

		expect(notice.isPending("i1")).toBe(false);
		user.set({ id: "ada" });
		expect(notice.isPending("i1")).toBe(true);
	});

	it("does nothing without a user", () => {
		user.set(null);

		notice.rememberWhenQueued(of(queued("i1"))).subscribe();
		notice.forget("i1");

		expect(notice.isPending("i1")).toBe(false);
		expect(localStorage.length).toBe(0);
	});

	it.each(["", "{}", "null", "[object Object]"])(
		"ignores %j as a stored value",
		value => {
			localStorage.setItem(ADA_KEY, value);

			expect(notice.isPending("i1")).toBe(false);
		}
	);

	it("survives a blocked storage", () => {
		const blocked = () => {
			throw new Error("blocked");
		};
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
		vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
		const received = vi.fn();

		notice.rememberWhenQueued(of(queued("i1"))).subscribe(received);
		notice.forget("i1");

		expect(received).toHaveBeenCalledTimes(1);
		expect(notice.isPending("i1")).toBe(false);
	});
});
