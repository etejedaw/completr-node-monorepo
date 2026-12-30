import { HttpClient, HttpContext } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { finalize, map, type Observable, shareReplay, tap } from "rxjs";

import { environment } from "../../../environments/environment";
import {
	SUPPRESS_CONFLICT_TOAST,
	SUPPRESS_RATE_LIMIT_TOAST,
	SUPPRESS_VALIDATION_TOAST
} from "../../shared/utils/validation-errors";
import {
	type LibraryImport,
	type LibraryImportGame,
	type LibraryImportSuggestion
} from "../models";
import { buildHttpParams } from "../utils/http-params";
import { ExportService, localIsoDate } from "./export";
import {
	type LatestLibraryImport,
	type LibraryImportRowsPage,
	type LibraryImportRowsQuery,
	type LibraryImportsPage,
	type LibraryImportsQuery,
	type LibraryImportUpload,
	type ResolvedLibraryImportRow,
	type UndoneLibraryImport
} from "./library-imports.model";
import { LibraryImportsNoticeService } from "./library-imports-notice";

const LIBRARY_IMPORTS_URL = `${environment.apiUrl}/users/me/library-imports`;

function importUrl(importId: string): string {
	return `${LIBRARY_IMPORTS_URL}/${encodeURIComponent(importId)}`;
}

function rowUrl(importId: string, rowId: string): string {
	return `${importUrl(importId)}/rows/${encodeURIComponent(rowId)}`;
}

function withoutInterceptorToasts(): HttpContext {
	return new HttpContext()
		.set(SUPPRESS_CONFLICT_TOAST, true)
		.set(SUPPRESS_RATE_LIMIT_TOAST, true);
}

@Injectable({ providedIn: "root" })
export class LibraryImportsService {
	private readonly http = inject(HttpClient);
	private readonly exportService = inject(ExportService);
	private readonly notice = inject(LibraryImportsNoticeService);
	private uploadInFlight: Observable<LibraryImport> | null = null;

	pendingUpload(): Observable<LibraryImport> | null {
		return this.uploadInFlight;
	}

	upload({
		file,
		type,
		isPublic
	}: LibraryImportUpload): Observable<LibraryImport> {
		if (this.uploadInFlight) return this.uploadInFlight;
		const request = this.http
			.post<{ data: { import: LibraryImport } }>(
				LIBRARY_IMPORTS_URL,
				file,
				{
					headers: { "Content-Type": "text/csv" },
					params: buildHttpParams({ type, is_public: isPublic }),
					context: withoutInterceptorToasts()
				}
			)
			.pipe(map(res => res.data.import));
		this.uploadInFlight = this.notice.rememberWhenQueued(request).pipe(
			finalize(() => (this.uploadInFlight = null)),
			shareReplay({ bufferSize: 1, refCount: false })
		);
		return this.uploadInFlight;
	}

	latest(): Observable<LatestLibraryImport> {
		return this.http
			.get<{ data: LatestLibraryImport }>(
				`${LIBRARY_IMPORTS_URL}/latest`,
				{ context: withoutInterceptorToasts() }
			)
			.pipe(map(res => res.data));
	}

	list(query: LibraryImportsQuery): Observable<LibraryImportsPage> {
		return this.http
			.get<{ data: LibraryImportsPage }>(LIBRARY_IMPORTS_URL, {
				params: buildHttpParams({ ...query }),
				context: withoutInterceptorToasts()
			})
			.pipe(map(res => res.data));
	}

	find(importId: string): Observable<LibraryImport> {
		return this.http
			.get<{ data: { import: LibraryImport } }>(importUrl(importId), {
				context: withoutInterceptorToasts().set(
					SUPPRESS_VALIDATION_TOAST,
					true
				)
			})
			.pipe(map(res => res.data.import));
	}

	rows(
		importId: string,
		query: LibraryImportRowsQuery
	): Observable<LibraryImportRowsPage> {
		return this.http
			.get<{ data: LibraryImportRowsPage }>(
				`${importUrl(importId)}/rows`,
				{
					params: buildHttpParams({ ...query }),
					context: withoutInterceptorToasts()
				}
			)
			.pipe(map(res => res.data));
	}

	downloadLog(importId: string): Observable<void> {
		return this.exportService.downloadAttachment(
			`${importUrl(importId)}/rows/export`,
			`completr-library-import-${localIsoDate(new Date())}.csv`,
			{ format: "csv" }
		);
	}

	retry(importId: string): Observable<LibraryImport> {
		const request = this.http
			.post<{ data: { import: LibraryImport } }>(
				`${importUrl(importId)}/retry`,
				null,
				{ context: withoutInterceptorToasts() }
			)
			.pipe(map(res => res.data.import));
		return this.notice
			.rememberWhenQueued(request)
			.pipe(shareReplay({ bufferSize: 1, refCount: false }));
	}

	candidates(
		importId: string,
		rowId: string
	): Observable<LibraryImportGame[]> {
		return this.http
			.get<{ data: { games: LibraryImportGame[] } }>(
				`${rowUrl(importId, rowId)}/candidates`,
				{ context: withoutInterceptorToasts() }
			)
			.pipe(map(res => res.data.games));
	}

	resolve(
		importId: string,
		rowId: string,
		gameId: string
	): Observable<ResolvedLibraryImportRow> {
		return this.http
			.post<{ data: ResolvedLibraryImportRow }>(
				`${rowUrl(importId, rowId)}/resolve`,
				{ gameId },
				{ context: withoutInterceptorToasts() }
			)
			.pipe(map(res => res.data));
	}

	undo(importId: string): Observable<UndoneLibraryImport> {
		return this.http
			.post<{ data: UndoneLibraryImport }>(
				`${importUrl(importId)}/undo`,
				null,
				{ context: withoutInterceptorToasts() }
			)
			.pipe(
				map(res => res.data),
				tap(() => this.notice.forget(importId))
			);
	}

	suggestions(importId: string): Observable<LibraryImportSuggestion[]> {
		return this.http
			.get<{ data: { games: LibraryImportSuggestion[] } }>(
				`${importUrl(importId)}/suggestions`,
				{ context: withoutInterceptorToasts() }
			)
			.pipe(map(res => res.data.games));
	}
}
