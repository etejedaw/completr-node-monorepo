import { effect, inject, signal, untracked } from "@angular/core";
import { catchError, type Observable, switchMap, throwError } from "rxjs";

import { AuthService } from "../../core/services/auth";
import { OwnListPageSizeService } from "../../core/services/own-list-page-size";
import { problemType } from "../../core/utils/problem-details";
import { OWN_LIST_PAGE_SIZE } from "../constants/page-sizes";
import {
	type OwnListPage,
	type OwnListPager
} from "./inject-own-list-pager.model";

const PAGE_SIZE_PREMIUM_ERROR = "PAGE_SIZE_PREMIUM";

export function injectOwnListPager(reload: () => void): OwnListPager {
	const auth = inject(AuthService);
	const pageSize = inject(OwnListPageSizeService);
	const offset = signal(0);
	const limit = signal(pageSize.size());
	let hasRequested = false;

	const resize = (size: number) => {
		if (size === limit()) return;
		limit.set(size);
		offset.update(current => Math.floor(current / size) * size);
	};

	const currentPage = (): OwnListPage => ({
		limit: limit(),
		offset: offset()
	});

	const fetch = <T>(request: (page: OwnListPage) => Observable<T>) =>
		auth.userSettled().pipe(
			switchMap(() => {
				resize(pageSize.size());
				hasRequested = true;
				return request(currentPage());
			}),
			catchError((error: unknown) => {
				if (
					problemType(error) !== PAGE_SIZE_PREMIUM_ERROR ||
					limit() === OWN_LIST_PAGE_SIZE
				)
					return throwError(() => error);
				pageSize.rejectLargePages();
				resize(OWN_LIST_PAGE_SIZE);
				return request(currentPage());
			})
		);

	effect(() => {
		const size = pageSize.size();
		untracked(() => {
			if (hasRequested && size !== limit()) reload();
		});
	});

	return { offset, limit: limit.asReadonly(), fetch };
}
