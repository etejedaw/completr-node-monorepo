import { computed, inject, Injectable } from "@angular/core";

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
	readonly size = computed(() =>
		this.canUseLargePages() && this.auth.user()?.largePagesEnabled !== false
			? LARGE_OWN_LIST_PAGE_SIZE
			: OWN_LIST_PAGE_SIZE
	);
}
