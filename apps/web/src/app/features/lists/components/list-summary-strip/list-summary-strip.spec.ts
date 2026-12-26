import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { environment } from "../../../../../environments/environment";
import { type ListItem } from "../../../../core/models";
import { ListSummaryStrip } from "./list-summary-strip";

function item(id: number, data: Partial<ListItem> = {}): ListItem {
	return {
		id: `item-${id}`,
		position: id,
		game: {
			id: `game-${id}`,
			code: `game-${id}`,
			title: `Game ${id}`,
			isDlc: false
		},
		...data
	};
}

describe("ListSummaryStrip", () => {
	function renderStrip(items: ListItem[]) {
		const fixture = TestBed.createComponent(ListSummaryStrip);
		fixture.componentRef.setInput("items", items);
		fixture.componentRef.setInput("scoreSource", "metacritic");
		fixture.componentRef.setInput("durationSource", "hltb");
		fixture.detectChanges();
		const element = fixture.nativeElement as HTMLElement;
		const groups = () =>
			Array.from(element.querySelectorAll("dl > div"), group =>
				Array.from(
					group.querySelectorAll("dt, dd:first-of-type, dd span"),
					part => part.textContent!.trim()
				).join(" ")
			);
		return { fixture, element, groups };
	}

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
	});

	it("shows total and average time and average score with their sources", () => {
		const { groups } = renderStrip([
			item(1, { duration: 10, score: 4.5 }),
			item(2, { duration: 25.5, score: 4 })
		]);

		expect(groups()).toEqual([
			"Total time 35.5h HLTB 2 of 2 games",
			"Avg time 17.8h HLTB 2 of 2 games",
			"Avg score 4.25 metacritic 2 of 2 games"
		]);
	});

	it("names the score source once the sources arrive", () => {
		const { fixture, groups } = renderStrip([item(1, { score: 3 })]);

		TestBed.inject(HttpTestingController)
			.expectOne(`${environment.apiUrl}/score-sources`)
			.flush({
				data: {
					sources: [
						{
							code: "metacritic",
							name: "Metacritic",
							scale: 100,
							priority: 1
						}
					]
				}
			});
		fixture.detectChanges();

		expect(groups()).toEqual(["Avg score 3 Metacritic 1 of 1 game"]);
	});

	it("leaves zero, null, missing and junk values out of each average", () => {
		const { groups } = renderStrip([
			item(1, { duration: 8, score: 0 }),
			item(2, { duration: 0, score: 3 }),
			item(3, { duration: null as unknown as number }),
			item(4, { duration: -5, score: Number.NaN }),
			item(5, {
				duration: "12" as unknown as number,
				score: Number.POSITIVE_INFINITY
			})
		]);

		expect(groups()).toEqual([
			"Total time 8h HLTB 1 of 5 games",
			"Avg time 8h HLTB 1 of 5 games",
			"Avg score 3 metacritic 1 of 5 games"
		]);
	});

	it("hides the metric that has no data", () => {
		const { groups } = renderStrip([item(1, { score: 2 }), item(2)]);

		expect(groups()).toEqual(["Avg score 2 metacritic 1 of 2 games"]);
	});

	it.each([
		["an empty list", []],
		["a list without any data", [item(1), item(2, { score: 0 })]]
	])("renders no strip for %s", (_case, items) => {
		const { element } = renderStrip(items);

		expect(element.querySelector("dl")).toBeNull();
	});

	it("follows the items through quick successive changes", () => {
		const { fixture, element, groups } = renderStrip([
			item(1, { duration: 5 })
		]);

		fixture.componentRef.setInput("items", []);
		fixture.componentRef.setInput("items", [
			item(1, { duration: 5 }),
			item(2, { duration: 1500 })
		]);
		fixture.detectChanges();

		expect(groups()[0]).toBe("Total time 1,505h HLTB 2 of 2 games");

		fixture.componentRef.setInput("items", []);
		fixture.detectChanges();

		expect(element.querySelector("dl")).toBeNull();
	});
});
