import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
	type HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { screen } from "@testing-library/angular";

import { environment } from "../../../../../environments/environment";
import { errorInterceptor } from "../../../../core/interceptors/error.interceptor";
import {
	type LibraryImport,
	type LibraryImportRow
} from "../../../../core/models";
import { AuthService } from "../../../../core/services/auth";
import { type ImportSpace } from "../../../../core/services/library-imports.model";
import { ToastService } from "../../../../core/services/toast";
import { libraryImport } from "./library-import.fixtures";

export const IMPORTS_URL = `${environment.apiUrl}/users/me/library-imports`;
export const NOTICE_KEY = "completr.import-notice.u1";
export const UNLIMITED: ImportSpace = { used: 10, limit: null };
export const RUNNING = libraryImport({
	status: "running",
	processedRows: 20,
	completedAt: null
});

export const toast = {
	success: vi.fn(),
	warning: vi.fn(),
	error: vi.fn(),
	info: vi.fn(),
	premium: vi.fn()
};

export function importScreenProviders() {
	const user = { id: "u1", username: "ada" };
	return [
		provideHttpClient(withInterceptors([errorInterceptor])),
		provideHttpClientTesting(),
		{
			provide: AuthService,
			useValue: {
				token: () => null,
				user: () => user,
				refresh: vi.fn(),
				clearSession: vi.fn()
			}
		},
		{ provide: ToastService, useValue: toast }
	];
}

export function fail(request: TestRequest, status: number, type?: string) {
	request.flush(type ? { type } : null, { status, statusText: "Error" });
}

export function stubImportBrowser() {
	let isTabHidden = false;
	localStorage.clear();
	Object.values(toast).forEach(fn => fn.mockReset());
	vi.spyOn(document, "hidden", "get").mockImplementation(() => isTabHidden);
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: false,
		media: query,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	return {
		setTabHidden(hidden: boolean) {
			isTabHidden = hidden;
			document.dispatchEvent(new Event("visibilitychange"));
		}
	};
}

export function restoreImportBrowser() {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	localStorage.clear();
}

export function importApi(http: HttpTestingController) {
	const history = () =>
		http.expectOne(req => req.method === "GET" && req.url === IMPORTS_URL);
	return {
		history,
		flushHistory: (imports: LibraryImport[], total = imports.length) =>
			history().flush({ data: { imports, total } }),
		flushLatest: (
			current: LibraryImport | null,
			shelf: ImportSpace = UNLIMITED,
			wishlist: ImportSpace = UNLIMITED
		) =>
			http.expectOne(`${IMPORTS_URL}/latest`).flush({
				data: { import: current, shelf, wishlist }
			}),
		flushImport: (current: LibraryImport) =>
			http
				.expectOne(`${IMPORTS_URL}/${current.id}`)
				.flush({ data: { import: current } }),
		flushSuggestions: (games: object[] = [], importId = "i1") =>
			http
				.expectOne(`${IMPORTS_URL}/${importId}/suggestions`)
				.flush({ data: { games } }),
		rows: (result: string | null = null, importId = "i1") =>
			http.expectOne(
				req =>
					req.url === `${IMPORTS_URL}/${importId}/rows` &&
					req.params.get("result") === result
			),
		uploads: () =>
			http.match(req => req.method === "POST" && req.url === IMPORTS_URL)
	};
}

export function flushRows(
	request: TestRequest,
	rows: LibraryImportRow[],
	total = rows.length
) {
	request.flush({ data: { rows, total } });
}

export function importButton() {
	return screen.getByRole("button", {
		name: /^(Import (library|wishlist)|Uploading…)$/
	});
}
