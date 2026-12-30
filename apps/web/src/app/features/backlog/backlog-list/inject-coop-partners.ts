import { computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed, toObservable } from "@angular/core/rxjs-interop";
import { catchError, EMPTY, filter, merge, Subject, switchMap } from "rxjs";

import { type UiPickerOption } from "../../../shared/ui";
import { CoopRunsService } from "../../coop-runs/coop-runs";
import { type CoopPartner } from "../../coop-runs/coop-runs.model";
import {
	type CoopPartnersConfig,
	type CoopPartnersStatus
} from "./inject-coop-partners.model";

function partnerOption(partner: CoopPartner): UiPickerOption {
	const label = partner.name || partner.username;
	return {
		value: partner.userId,
		label,
		avatar: { src: partner.avatarUrl, name: label },
		count: partner.sharedRuns
	};
}

export function injectCoopPartners(config: CoopPartnersConfig) {
	const coopRunsService = inject(CoopRunsService);
	const partners = signal<readonly CoopPartner[]>([]);
	const status = signal<CoopPartnersStatus>("loading");
	const retries = new Subject<void>();

	merge(toObservable(config.panelOpen).pipe(filter(Boolean)), retries)
		.pipe(
			switchMap(() => {
				if (status() === "error") status.set("loading");
				return coopRunsService.getPartners().pipe(
					catchError(() => {
						status.set("error");
						return EMPTY;
					})
				);
			}),
			takeUntilDestroyed()
		)
		.subscribe(loaded => {
			partners.set(loaded);
			status.set("ready");
		});

	const options = computed<UiPickerOption[]>(() => {
		const known = partners().map(partnerOption);
		if (status() !== "ready") return known;
		const knownIds = new Set(known.map(option => option.value));
		const missing = config
			.selected()
			.filter(id => !knownIds.has(id))
			.map(id => ({
				value: id,
				label: "Former co-op partner",
				icon: "person_off"
			}));
		return [...known, ...missing];
	});

	return {
		options,
		status: status.asReadonly(),
		retry: () => retries.next()
	};
}
