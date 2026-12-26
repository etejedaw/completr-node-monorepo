export interface ListSummaryMetric {
	label: string;
	value: number;
	format: string;
	unit: string;
	source: string;
	coverage: string | null;
}
