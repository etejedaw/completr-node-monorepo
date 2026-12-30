import { DatePipe, formatDate } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	LOCALE_ID,
	output
} from "@angular/core";
import { RouterLink } from "@angular/router";

import { type BacklogEntry, type GamePlatinum } from "../../../../core/models";
import { BacklogStatusBadge } from "../../../../shared/components/backlog-status-badge/backlog-status-badge";
import { CompilationSummaryBadge } from "../../../../shared/components/compilation-summary-badge/compilation-summary-badge";
import { ExpandableText } from "../../../../shared/components/expandable-text/expandable-text";
import { GamePoster } from "../../../../shared/components/game-poster/game-poster";
import { PlatinumTrophy } from "../../../../shared/components/platinum-trophy/platinum-trophy";
import { PrivateRunLock } from "../../../../shared/components/private-run-lock/private-run-lock";
import { RatioSummary } from "../../../../shared/components/ratio-summary/ratio-summary";
import { StarRating } from "../../../../shared/components/star-rating/star-rating";
import { CoverUrlPipe } from "../../../../shared/pipes/cover-url";
import { GameArtPipe } from "../../../../shared/pipes/game-art";
import { UiAvatar, UiBadge, UiButton, UiEyebrow } from "../../../../shared/ui";
import { type ProgressNote } from "../../../backlog-progress/backlog-progress.model";
import { type CoopMember } from "../../../coop-runs/coop-runs.model";
import { MAX_CRITIC_SCORE } from "../reference-values";
import { type SummaryFact } from "./backlog-entry-summary.model";

const STATUSES_WITH_PROGRESS = new Set(["playing", "endless", "not_started"]);
const RUN_DATE_FORMAT = "MMM d, y";
const MISSING_VALUE = "—";

@Component({
	selector: "app-backlog-entry-summary",
	imports: [
		BacklogStatusBadge,
		CompilationSummaryBadge,
		CoverUrlPipe,
		DatePipe,
		ExpandableText,
		GamePoster,
		PlatinumTrophy,
		PrivateRunLock,
		RatioSummary,
		RouterLink,
		StarRating,
		UiAvatar,
		UiBadge,
		UiButton,
		UiEyebrow,
		GameArtPipe
	],
	templateUrl: "./backlog-entry-summary.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class BacklogEntrySummary {
	readonly entry = input.required<BacklogEntry>();
	readonly moodTags = input<readonly string[]>([]);
	readonly progressNotes = input<readonly ProgressNote[]>([]);
	readonly coopMembers = input<readonly CoopMember[]>([]);
	readonly platinum = input<GamePlatinum | null>(null);
	readonly finishableCompilation = input<string | null>(null);
	readonly navigated = output<void>();
	readonly compilationFinishRequested = output<void>();

	private readonly locale = inject(LOCALE_ID);

	protected readonly isPlatinumRun = computed(
		() => this.platinum()?.backlogId === this.entry().id
	);

	protected readonly hasRatio = computed(() => {
		const e = this.entry();
		return e.ratio != null || e.personalRatio != null;
	});

	protected readonly latestProgress = computed(() =>
		STATUSES_WITH_PROGRESS.has(this.entry().status)
			? (this.progressNotes()[0] ?? null)
			: null
	);

	protected readonly hasJournal = computed(() => {
		const e = this.entry();
		return (
			!!this.latestProgress() ||
			!!e.notes ||
			(!!e.hasReview && !!e.reviewContent)
		);
	});

	protected readonly runFacts = computed<SummaryFact[]>(() => {
		const e = this.entry();
		const facts: SummaryFact[] = [
			{ label: "Played", value: this.formatHours(e.realDuration) }
		];
		if (e.startedAt)
			facts.push({
				label: "Started",
				value: this.formatDay(e.startedAt)
			});
		if (e.finishedAt)
			facts.push({
				label: "Finished",
				value: this.formatDay(e.finishedAt)
			});
		facts.push({ label: "Platform", value: e.platform.abbreviation });
		facts.push({
			label: "Visibility",
			value: e.isPublic ? "Public" : "Private · only you"
		});
		const platinum = this.platinum();
		if (platinum)
			facts.push({
				label: "Platinum",
				value: this.describePlatinum(platinum)
			});
		return facts;
	});

	protected readonly referenceFacts = computed<SummaryFact[]>(() => {
		const e = this.entry();
		return [
			{
				label: "Critic score",
				value:
					e.score != null
						? `${e.score} / ${MAX_CRITIC_SCORE}`
						: MISSING_VALUE
			},
			{ label: "Duration", value: this.formatHours(e.duration) }
		];
	});

	protected memberName(member: CoopMember): string {
		return member.name || member.username;
	}

	private describePlatinum(platinum: GamePlatinum): string {
		const where = this.isPlatinumRun() ? "This run" : "Another run";
		return platinum.platinumedAt
			? `${where} · ${this.formatDay(platinum.platinumedAt)}`
			: where;
	}

	private formatHours(hours: number | null | undefined): string {
		return hours ? `${hours}h` : MISSING_VALUE;
	}

	private formatDay(day: string): string {
		return formatDate(day, RUN_DATE_FORMAT, this.locale);
	}
}
