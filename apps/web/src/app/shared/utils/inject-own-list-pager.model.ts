import { type Signal, type WritableSignal } from "@angular/core";
import { type Observable } from "rxjs";

export interface OwnListPage {
	limit: number;
	offset: number;
}

export interface OwnListPager {
	readonly offset: WritableSignal<number>;
	readonly limit: Signal<number>;
	fetch: <T>(request: (page: OwnListPage) => Observable<T>) => Observable<T>;
}
