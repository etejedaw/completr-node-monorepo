import { DatePipe, NgTemplateOutlet } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	output,
	signal,
	viewChild
} from "@angular/core";
import { NgpPopover, NgpPopoverTrigger } from "ng-primitives/popover";

import { ViewportService } from "../../../core/services/viewport";
import { UiBottomSheet, UiMonthYearGrid } from "../../ui";

const YEARS_BEFORE_TODAY = 4;
const YEARS_AFTER_TODAY = 1;

@Component({
	selector: "app-month-year-picker",
	imports: [
		DatePipe,
		NgTemplateOutlet,
		NgpPopover,
		NgpPopoverTrigger,
		UiBottomSheet,
		UiMonthYearGrid
	],
	templateUrl: "./month-year-picker.html",
	host: { class: "inline-block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonthYearPicker {
	readonly month = input.required<Date>();
	readonly minYear = input<number | null>(null);
	readonly maxYear = input<number | null>(null);
	readonly monthChosen = output<Date>();

	protected readonly isMobile = inject(ViewportService).isMobile;
	protected readonly sheetOpen = signal(false);
	private readonly popoverTrigger = viewChild(NgpPopoverTrigger);
	private readonly currentYear = new Date().getFullYear();

	private readonly shownYear = computed(() => this.month().getFullYear());
	protected readonly firstDay = computed(() => {
		const first = this.minYear() ?? this.currentYear - YEARS_BEFORE_TODAY;
		return new Date(Math.min(first, this.shownYear()), 0, 1);
	});
	protected readonly lastDay = computed(() => {
		const last = this.maxYear() ?? this.currentYear + YEARS_AFTER_TODAY;
		return new Date(Math.max(last, this.shownYear()), 11, 31);
	});

	protected openSheet() {
		if (this.isMobile()) this.sheetOpen.set(true);
	}

	protected chooseMonth(month: Date) {
		this.monthChosen.emit(month);
		this.sheetOpen.set(false);
		this.popoverTrigger()?.hide("program");
	}
}
