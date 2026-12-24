import {
	computed,
	DestroyRef,
	inject,
	type Signal,
	signal
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";

import { type UserTag } from "../../core/services/mood-tags.model";

const SELECTED_TAG_PARAM = "tag";

export function injectSelectedTag(tags: Signal<readonly UserTag[]>) {
	const route = inject(ActivatedRoute);
	const router = inject(Router);
	const destroyRef = inject(DestroyRef);

	const urlName = () => route.snapshot.queryParamMap.get(SELECTED_TAG_PARAM);
	const name = signal(urlName());
	const selected = computed(
		() => tags().find(tag => tag.tag === name()) ?? tags().at(0) ?? null
	);

	const writeUrl = (tag: string | null, replaceUrl: boolean) => {
		if (destroyRef.destroyed) return;
		void router.navigate([], {
			relativeTo: route,
			queryParams: { [SELECTED_TAG_PARAM]: tag },
			queryParamsHandling: "merge",
			replaceUrl
		});
	};

	const select = (tag: string) => {
		if (tag === selected()?.tag) return;
		name.set(tag);
		writeUrl(tag, false);
	};

	const replace = (tag: string | null) => {
		name.set(tag);
		if (tag !== urlName()) writeUrl(tag, true);
	};

	const settle = () => replace(selected()?.tag ?? null);

	route.queryParamMap
		.pipe(takeUntilDestroyed(destroyRef))
		.subscribe(params => {
			name.set(params.get(SELECTED_TAG_PARAM));
			if (tags().length > 0) settle();
		});

	return { selected, select, replace, settle };
}
