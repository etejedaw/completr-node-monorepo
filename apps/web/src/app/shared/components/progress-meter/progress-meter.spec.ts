import { TestBed } from "@angular/core/testing";

import { ProgressMeter } from "./progress-meter";

describe("ProgressMeter", () => {
	function createMeter(completed: number, total: number) {
		const fixture = TestBed.createComponent(ProgressMeter);
		fixture.componentRef.setInput("label", "Progress");
		fixture.componentRef.setInput("completed", completed);
		fixture.componentRef.setInput("total", total);
		fixture.detectChanges();
		return fixture;
	}

	function render(completed: number, total: number) {
		return createMeter(completed, total).nativeElement as HTMLElement;
	}

	function bar(element: HTMLElement) {
		return element.querySelector('[role="progressbar"]') as HTMLElement;
	}

	it("shows the label and the completed/total counter", () => {
		const element = render(3, 10);

		expect(element.textContent).toContain("Progress");
		expect(element.textContent).toContain("3/10");
		expect(element.textContent).not.toContain("Completed");
	});

	it("fills the bar proportionally", () => {
		const element = render(3, 10);

		expect(bar(element).getAttribute("aria-valuenow")).toBe("3");
		expect(bar(element).getAttribute("aria-valuemax")).toBe("10");
	});

	it("shows the Completed badge when every item is done", () => {
		const element = render(10, 10);

		expect(element.textContent).toContain("Completed");
	});

	it("shows the Completed badge when completed exceeds the total", () => {
		expect(render(12, 10).textContent).toContain("Completed");
	});

	it.each([
		{ completed: 1, total: 1 },
		{ completed: 3, total: 3 },
		{ completed: 3, total: 4 },
		{ completed: 999, total: 1000 }
	])(
		"keeps the counter and bar without the badge at $completed of $total",
		({ completed, total }) => {
			const element = render(completed, total);

			expect(element.textContent).not.toContain("Completed");
			expect(element.textContent).toContain(`${completed}/${total}`);
			expect(bar(element).getAttribute("aria-valuenow")).toBe(
				`${completed}`
			);
		}
	);

	it("shows the Completed badge from four items", () => {
		expect(render(4, 4).textContent).toContain("Completed");
	});

	it("removes the badge when a completed total drops to three", () => {
		const fixture = createMeter(4, 4);
		const element = fixture.nativeElement as HTMLElement;
		expect(element.textContent).toContain("Completed");

		fixture.componentRef.setInput("completed", 3);
		fixture.componentRef.setInput("total", 3);
		fixture.detectChanges();

		expect(element.textContent).not.toContain("Completed");
		expect(element.textContent).toContain("3/3");
	});

	it("never shows Completed for an empty total", () => {
		const element = render(0, 0);

		expect(element.textContent).not.toContain("Completed");
		expect(element.textContent).toContain("0/0");
		expect(bar(element).getAttribute("aria-valuemax")).toBe("1");
	});
});
