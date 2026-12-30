import { Injectable } from "@angular/core";
import {
	BehaviorSubject,
	debounceTime,
	filter,
	map,
	merge,
	type Observable,
	take,
	timer
} from "rxjs";

const CALM_SETTLE_MS = 150;

@Injectable({ providedIn: "root" })
export class InterruptionsService {
	private readonly holds = new BehaviorSubject(0);

	hold(): () => void {
		let released = false;
		this.holds.next(this.holds.value + 1);
		return () => {
			if (released) return;
			released = true;
			this.holds.next(this.holds.value - 1);
		};
	}

	isBusy(): boolean {
		return this.holds.value > 0;
	}

	whenCalm(): Observable<void> {
		return this.holds.pipe(
			debounceTime(CALM_SETTLE_MS),
			filter(holds => holds === 0),
			take(1),
			map(() => undefined)
		);
	}

	whenBusy(maxWaitMs: number): Observable<void> {
		return merge(
			this.holds.pipe(filter(holds => holds > 0)),
			timer(maxWaitMs)
		).pipe(
			take(1),
			map(() => undefined)
		);
	}
}
