import { DecimalPipe } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	type OnInit
} from "@angular/core";

import { type ListItem } from "../../../../core/models";
import { ScoreSourcesService } from "../../../../core/services/score-sources";
import { type ListSummaryMetric } from "./list-summary.model";

const DURATION_SOURCE_NAMES: Record<string, string> = {
	hltb: "HLTB",
	rawg: "RAWG",
	completr: "Completr"
};
const HOURS_FORMAT = "1.0-1";
const SCORE_FORMAT = "1.0-2";

function knownValues(values: (number | null | undefined)[]): number[] {
	return values.filter(
		(value): value is number => Number.isFinite(value) && value! > 0
	);
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

@Component({
	selector: "app-list-summary",
	imports: [DecimalPipe],
	template: `
		@if (metrics().length > 0) {
			<dl
				aria-label="List summary"
				class="m-0 flex flex-wrap justify-between gap-x-4 gap-y-3 sm:justify-start sm:gap-x-8"
			>
				@for (metric of metrics(); track metric.label) {
					<div
						class="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-2"
						[title]="metric.source"
					>
						<dt
							class="order-2 text-xs sm:text-sm text-fg-secondary"
						>
							{{ metric.label }}
							@if (metric.coverage) {
								<span
									class="block sm:inline text-xs text-fg-muted tabular-nums"
									>({{ metric.coverage }})</span
								>
							}
						</dt>
						<dd
							class="order-1 m-0 font-display text-xl sm:text-2xl font-bold leading-none text-fg tabular-nums"
						>
							{{ metric.value | number: metric.format
							}}{{ metric.unit }}
						</dd>
					</div>
				}
			</dl>
		}
	`,
	host: { class: "block empty:hidden" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ListSummary implements OnInit {
	private readonly scoreSourcesService = inject(ScoreSourcesService);

	readonly items = input.required<readonly ListItem[]>();
	readonly scoreSource = input.required<string>();
	readonly durationSource = input.required<string>();

	private readonly scoreSourceName = computed(
		() =>
			this.scoreSourcesService
				.sources()
				.find(source => source.code === this.scoreSource())?.name ??
			this.scoreSource()
	);
	private readonly durationSourceName = computed(
		() =>
			DURATION_SOURCE_NAMES[this.durationSource()] ??
			this.durationSource()
	);

	protected readonly metrics = computed<ListSummaryMetric[]>(() => [
		...this.durationMetrics(),
		...this.scoreMetrics()
	]);

	ngOnInit() {
		this.scoreSourcesService.load();
	}

	private durationMetrics(): ListSummaryMetric[] {
		const durations = knownValues(this.items().map(item => item.duration));
		if (durations.length === 0) return [];
		const total = sum(durations);
		const shared = {
			format: HOURS_FORMAT,
			unit: "h",
			source: `Times from ${this.durationSourceName()}`,
			coverage: this.coverage(durations.length)
		};
		return [
			{ label: "to play it all", value: total, ...shared },
			{ label: "per game", value: total / durations.length, ...shared }
		];
	}

	private scoreMetrics(): ListSummaryMetric[] {
		const scores = knownValues(this.items().map(item => item.score));
		if (scores.length === 0) return [];
		return [
			{
				label: "avg score",
				value: sum(scores) / scores.length,
				format: SCORE_FORMAT,
				unit: "",
				source: `Scores from ${this.scoreSourceName()}`,
				coverage: this.coverage(scores.length)
			}
		];
	}

	private coverage(counted: number): string | null {
		const total = this.items().length;
		return counted === total ? null : `${counted} of ${total} games`;
	}
}
