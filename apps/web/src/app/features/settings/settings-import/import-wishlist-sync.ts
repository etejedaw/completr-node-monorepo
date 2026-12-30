import {
	computed,
	effect,
	inject,
	type Signal,
	untracked
} from "@angular/core";

import { type LibraryImport } from "../../../core/models";
import { WishlistService } from "../../wishlist/wishlist";

export function injectImportWishlistSync(
	libraryImport: Signal<LibraryImport | null>
) {
	const wishlistService = inject(WishlistService);
	const wishlistChanges = computed(() => {
		const current = libraryImport();
		return current?.type === "wishlist"
			? `${current.id}|${current.status}|${current.counts.added}`
			: null;
	});

	effect(() => {
		if (wishlistChanges() === null) return;
		untracked(() => wishlistService.forgetLoadedIds());
	});
}
