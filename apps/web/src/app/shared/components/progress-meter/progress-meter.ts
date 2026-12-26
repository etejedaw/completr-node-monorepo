import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input
} from "@angular/core";

import { UiProgress } from "../../ui";
import { earnsCompletionMedal } from "../../utils/list-completion";

@Component({
	selector: "app-progress-meter",
	imports: [UiProgress],
	template: `
		<div class="flex flex-1 min-w-0 flex-col gap-1.5">
			<div class="flex items-center justify-between gap-3 text-xs">
				<span
					class="font-semibold uppercase tracking-[0.14em] text-fg-muted"
					>{{ label() }}</span
				>
				<span
					class="flex items-center gap-1.5 font-semibold text-fg tabular-nums"
				>
					@if (hasCompletionMedal()) {
						<span class="text-success">Completed</span>
					}
					{{ completed() }}/{{ total() }}
				</span>
			</div>
			<ui-progress
				[value]="completed()"
				[max]="total() || 1"
				indicatorClass="bg-gradient-to-r from-brand to-success"
			/>
		</div>
		@if (hasCompletionMedal()) {
			<span
				aria-hidden="true"
				class="material-icons shrink-0 -my-3 -mx-2 text-5xl text-success"
				>military_tech</span
			>
		}
	`,
	host: { class: "flex items-center gap-3" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProgressMeter {
	readonly label = input.required<string>();
	readonly completed = input.required<number>();
	readonly total = input.required<number>();

	protected readonly hasCompletionMedal = computed(() =>
		earnsCompletionMedal(this.completed(), this.total())
	);
}
