import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";

import { environment } from "../../../../../environments/environment";
import { type ListItem } from "../../../../core/models";
import { ListSummary } from "./list-summary";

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

describe("ListSummary", () => {
	function renderSummary(items: ListItem[]) {
		const fixture = TestBed.createComponent(ListSummary);
		fixture.componentRef.setInput("items", items);
		fixture.componentRef.setInput("scoreSource", "metacritic");
		fixture.componentRef.setInput("durationSource", "hltb");
		fixture.detectChanges();
		const element = fixture.nativeElement as HTMLElement;
		const groups = () =>
			Array.from(element.querySelectorAll("dl > div"), group =>
				[group.querySelector("dd")!, group.querySelector("dt")!]
					.map(part => part.textContent!.replace(/\s+/g, " ").trim())
					.join(" ")
			);
		const sources = () =>
			Array.from(
				element.querySelectorAll<HTMLElement>("dl > div"),
				group => group.title
			);
		return { fixture, element, groups, sources };
	}

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
	});

	it("shows total and average time and average score with their sources", () => {
		const { groups, sources } = renderSummary([
			item(1, { duration: 10, score: 4.5 }),
			item(2, { duration: 25.5, score: 4 })
		]);

		expect(groups()).toEqual([
			"35.5h to play it all",
			"17.8h per game",
			"4.25 avg score"
		]);
		expect(sources()).toEqual([
			"Times from HLTB",
			"Times from HLTB",
			"Scores from metacritic"
		]);
	});

	it("names the score source once the sources arrive", () => {
		const { fixture, sources } = renderSummary([item(1, { score: 3 })]);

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

		expect(sources()).toEqual(["Scores from Metacritic"]);
	});

	it("leaves zero, null, missing and junk values out of each average", () => {
		const { groups } = renderSummary([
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
			"8h to play it all (1 of 5 games)",
			"8h per game (1 of 5 games)",
			"3 avg score (1 of 5 games)"
		]);
	});

	it("hides the metric that has no data", () => {
		const { groups } = renderSummary([item(1, { score: 2 }), item(2)]);

		expect(groups()).toEqual(["2 avg score (1 of 2 games)"]);
	});

	it.each([
		["an empty list", []],
		["a list without any data", [item(1), item(2, { score: 0 })]]
	])("renders nothing for %s", (_case, items) => {
		const { element } = renderSummary(items);

		expect(element.querySelector("dl")).toBeNull();
	});

	it("follows the items through quick successive changes", () => {
		const { fixture, element, groups } = renderSummary([
			item(1, { duration: 5 })
		]);

		fixture.componentRef.setInput("items", []);
		fixture.componentRef.setInput("items", [
			item(1, { duration: 5 }),
			item(2, { duration: 1500 })
		]);
		fixture.detectChanges();

		expect(groups()[0]).toBe("1,505h to play it all");

		fixture.componentRef.setInput("items", []);
		fixture.detectChanges();

		expect(element.querySelector("dl")).toBeNull();
	});
});
