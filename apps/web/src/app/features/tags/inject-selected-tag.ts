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
import { hasTagCode, tagCode } from "../../shared/utils/tag-code";

const SELECTED_TAG_PARAM = "tag";

export function injectSelectedTag(tags: Signal<readonly UserTag[]>) {
	const route = inject(ActivatedRoute);
	const router = inject(Router);
	const destroyRef = inject(DestroyRef);

	const urlCode = () => route.snapshot.queryParamMap.get(SELECTED_TAG_PARAM);
	const code = signal(urlCode());
	const selected = computed(() => {
		const chosen = code();
		const matching = chosen
			? (tags().find(tag => tag.code === chosen) ??
				tags().find(tag => hasTagCode(tag, tagCode(chosen))))
			: undefined;
		return matching ?? tags().at(0) ?? null;
	});

	const writeUrl = (newCode: string | null, replaceUrl: boolean) => {
		if (destroyRef.destroyed) return;
		void router.navigate([], {
			relativeTo: route,
			queryParams: { [SELECTED_TAG_PARAM]: newCode },
			queryParamsHandling: "merge",
			replaceUrl
		});
	};

	const select = (newCode: string) => {
		if (newCode === selected()?.code) return;
		code.set(newCode);
		writeUrl(newCode, false);
	};

	const replace = (newCode: string | null) => {
		code.set(newCode);
		if (newCode !== urlCode()) writeUrl(newCode, true);
	};

	const settle = () => replace(selected()?.code ?? null);

	route.queryParamMap
		.pipe(takeUntilDestroyed(destroyRef))
		.subscribe(params => {
			code.set(params.get(SELECTED_TAG_PARAM));
			if (tags().length > 0) settle();
		});

	return { selected, select, replace, settle };
}
