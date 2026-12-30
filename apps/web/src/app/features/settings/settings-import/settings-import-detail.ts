import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { map } from "rxjs";

import { ImportDetail } from "./components/import-detail";

@Component({
	selector: "app-settings-import-detail",
	imports: [ImportDetail, RouterLink],
	template: `
		<div class="flex flex-col gap-4">
			<a
				class="inline-flex items-center gap-1.5 self-start rounded-sm text-sm font-medium text-fg-secondary no-underline tap:min-h-[44px] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
				routerLink="/settings/import"
			>
				<span aria-hidden="true" class="material-icons text-base"
					>arrow_back</span
				>
				Back to Import library
			</a>
			@for (page of [{ importId: importId() }]; track page.importId) {
				<app-import-detail [importId]="page.importId" />
			}
		</div>
	`,
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsImportDetail {
	private readonly route = inject(ActivatedRoute);

	protected readonly importId = toSignal(
		this.route.paramMap.pipe(map(params => params.get("importId") ?? "")),
		{ initialValue: this.route.snapshot.paramMap.get("importId") ?? "" }
	);
}
