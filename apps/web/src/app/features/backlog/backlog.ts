import { HttpClient, HttpContext } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map } from "rxjs";

import { environment } from "../../../environments/environment";
import { type BulkResponse } from "../../core/models";
import { buildHttpParams } from "../../core/utils/http-params";
import {
	SUPPRESS_CONFLICT_TOAST,
	SUPPRESS_RATE_LIMIT_TOAST,
	SUPPRESS_VALIDATION_TOAST
} from "../../shared/utils/validation-errors";
import {
	type BacklogBulkRequests,
	type BacklogBulkResults,
	type BacklogFilters,
	type BacklogListResponse,
	type BacklogSingleResponse,
	type BacklogUpdateResponse,
	type CompilationPromptResponse,
	type CreateBacklogDto,
	type UpdateBacklogDto
} from "./backlog.model";

@Injectable({ providedIn: "root" })
export class BacklogService {
	private readonly http = inject(HttpClient);
	private readonly baseUrl = `${environment.apiUrl}/users/me/backlog`;

	getMyBacklog(filters: BacklogFilters = {}) {
		const params = buildHttpParams(filters);
		return this.http.get<BacklogListResponse>(this.baseUrl, { params });
	}

	create(dto: CreateBacklogDto) {
		return this.http
			.post<BacklogSingleResponse>(this.baseUrl, dto)
			.pipe(map(res => res.data.backlog));
	}

	update(id: string, dto: UpdateBacklogDto) {
		return this.http
			.patch<BacklogUpdateResponse>(`${this.baseUrl}/${id}`, dto)
			.pipe(map(res => res.data));
	}

	delete(id: string) {
		return this.http.delete(`${this.baseUrl}/${id}`);
	}

	getCompilationPrompt(id: string) {
		return this.http
			.get<CompilationPromptResponse>(
				`${this.baseUrl}/${id}/compilation-prompt`,
				{
					context: new HttpContext()
						.set(SUPPRESS_CONFLICT_TOAST, true)
						.set(SUPPRESS_RATE_LIMIT_TOAST, true)
						.set(SUPPRESS_VALIDATION_TOAST, true)
				}
			)
			.pipe(map(res => res.data.prompt));
	}

	createCompilationSummary(id: string) {
		return this.http
			.post<BacklogSingleResponse>(
				`${this.baseUrl}/${id}/compilation-summary`,
				{},
				{ context: new HttpContext().set(SUPPRESS_CONFLICT_TOAST, true) }
			)
			.pipe(map(res => res.data.backlog));
	}

	bulk<TAction extends keyof BacklogBulkRequests>(
		action: TAction,
		body: BacklogBulkRequests[TAction]
	) {
		return this.http
			.post<BulkResponse<BacklogBulkResults[TAction]>>(
				`${this.baseUrl}/bulk`,
				body,
				{ params: { action } }
			)
			.pipe(map(res => res.data));
	}
}
