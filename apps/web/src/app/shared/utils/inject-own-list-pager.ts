import { effect, inject, signal, untracked } from "@angular/core";
import { type Observable, switchMap } from "rxjs";

import { AuthService } from "../../core/services/auth";
import { OwnListPageSizeService } from "../../core/services/own-list-page-size";
import {
	type OwnListPage,
	type OwnListPager
} from "./inject-own-list-pager.model";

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
