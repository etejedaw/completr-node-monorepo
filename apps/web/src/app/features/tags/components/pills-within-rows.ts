import { type PillRowsOptions } from "./pills-within-rows.model";

export function pillsWithinRows({
	widths,
	available,
	gap,
	maxRows,
	pinned
}: PillRowsOptions): ReadonlySet<number> {
	const everyPill = widths.map((_, index) => index);

	const fits = (pills: readonly number[]) => {
		let rows = 1;
		let used = 0;
		for (const pill of pills) {
			const needed =
				used === 0 ? widths[pill] : used + gap + widths[pill];
			if (used > 0 && needed > available) {
				rows++;
				used = widths[pill];
			} else used = needed;
		}
		return rows <= maxRows;
	};

	if (available <= 0 || fits(everyPill)) return new Set(everyPill);

	const firstPillsAndPinned = (count: number) =>
		everyPill.filter(index => index < count || index === pinned);

	let count = 0;
	while (fits(firstPillsAndPinned(count + 1))) count++;
	return new Set(firstPillsAndPinned(count));
}
