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
import { UiEyebrow } from "../../../../shared/ui";
import { type ListSummaryMetric } from "./list-summary-strip.model";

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
	selector: "app-list-summary-strip",
	imports: [DecimalPipe, UiEyebrow],
	template: `
		@if (metrics().length > 0) {
			<dl
				aria-label="List summary"
				class="m-0 mb-6 grid grid-flow-col auto-cols-fr rounded-card border border-line divide-x divide-line"
			>
				@for (metric of metrics(); track metric.label) {
					<div class="min-w-0 flex flex-col gap-1.5 p-3 sm:px-4">
						<dt uiEyebrow>{{ metric.label }}</dt>
						<dd
							class="m-0 font-display text-xl sm:text-2xl font-bold leading-none text-fg tabular-nums break-words"
						>
							{{ metric.value | number: metric.format
							}}{{ metric.unit }}
						</dd>
						<dd class="m-0 text-xs text-fg-muted tabular-nums">
							<span class="block">{{ metric.source }}</span>
							<span class="block">{{ metric.coverage }}</span>
						</dd>
					</div>
				}
			</dl>
		}
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ListSummaryStrip implements OnInit {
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
			source: this.durationSourceName(),
			coverage: this.coverage(durations.length)
		};
		return [
			{ label: "Total time", value: total, ...shared },
			{ label: "Avg time", value: total / durations.length, ...shared }
		];
	}

	private scoreMetrics(): ListSummaryMetric[] {
		const scores = knownValues(this.items().map(item => item.score));
		if (scores.length === 0) return [];
		return [
			{
				label: "Avg score",
				value: sum(scores) / scores.length,
				format: SCORE_FORMAT,
				unit: "",
				source: this.scoreSourceName(),
				coverage: this.coverage(scores.length)
			}
		];
	}

	private coverage(counted: number): string {
		const total = this.items().length;
		return `${counted} of ${total} ${total === 1 ? "game" : "games"}`;
	}
}
