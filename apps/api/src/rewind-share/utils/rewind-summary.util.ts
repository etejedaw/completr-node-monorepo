import { type RewindTotals } from "../../rewind/rewind.interface";
import {
	type ShareCopy,
	type ShareCountLabel
} from "../rewind-share.interface";
import { countLabel } from "./count-label.util";

export function rewindSummary(totals: RewindTotals, copy: ShareCopy): string {
	const { summary } = copy;
	const { finished, abandoned, started } = totals;
	const gamesThat = (verb: ShareCountLabel, count: number) =>
		`${count} ${countLabel(count, summary.games)} ${countLabel(count, verb)}`;

	if (finished > 0 && abandoned > 0) {
		const finishedPhrase = `${finished} ${countLabel(finished, summary.finished)}`;
		const abandonedPhrase = `${abandoned} ${countLabel(abandoned, summary.leftBehind)}`;
		return `${gamesThat(summary.played, finished + abandoned)}: ${finishedPhrase}${summary.lastSeparator}${abandonedPhrase}.`;
	}
	if (finished > 0) return `${gamesThat(summary.finished, finished)}.`;
	if (abandoned > 0) return `${gamesThat(summary.leftBehind, abandoned)}.`;
	if (started > 0) return `${gamesThat(summary.started, started)}.`;
	return summary.emptyYear;
}
