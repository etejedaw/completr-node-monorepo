import { computed, inject, Injectable, linkedSignal } from "@angular/core";
import { catchError, EMPTY } from "rxjs";

import {
	LARGE_OWN_LIST_PAGE_SIZE,
	OWN_LIST_PAGE_SIZE
} from "../../shared/constants/page-sizes";
import { AuthService } from "./auth";

@Injectable({ providedIn: "root" })
export class OwnListPageSizeService {
	private readonly auth = inject(AuthService);

	readonly canUseLargePages = computed(() =>
		this.auth.hasPremiumFeature("pagination.extended")
	);
	private readonly largePagesRejected = linkedSignal<boolean, boolean>({
		source: this.canUseLargePages,
		computation: () => false
	});
	readonly size = computed(() =>
		this.canUseLargePages() &&
		this.auth.user()?.largePagesEnabled !== false &&
		!this.largePagesRejected()
			? LARGE_OWN_LIST_PAGE_SIZE
			: OWN_LIST_PAGE_SIZE
	);

	rejectLargePages() {
		this.largePagesRejected.set(true);
		this.auth
			.loadUser()
			.pipe(catchError(() => EMPTY))
			.subscribe();
	}
}
