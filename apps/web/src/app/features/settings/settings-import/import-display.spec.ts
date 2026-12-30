import {
	type LibraryImport,
	type LibraryImportRow
} from "../../../core/models";
import {
	canMatchRow,
	canRetryImport,
	canUndoImport,
	countOfGames,
	rowExplanation,
	rowTitle
} from "./import-display";
import {
	libraryImport,
	libraryImportRow
} from "./testing/library-import.fixtures";

function importWith(overrides: Partial<LibraryImport>): LibraryImport {
	return libraryImport(overrides);
}

describe("import display", () => {
	it("explains packs as a possible compilation instead of a plain miss", () => {
		const pack = libraryImportRow({ reason: "possible_compilation" });
		const miss = libraryImportRow({ reason: null });

		expect(rowExplanation(pack)).toContain("pack with several games");
		expect(rowExplanation(miss)).toContain("couldn't match");
	});

	it("falls back to the result when the reason is unknown", () => {
		const row = libraryImportRow({
			result: "invalid",
			reason: "constructor"
		});

		expect(rowExplanation(row)).toBe(
			"We couldn't read this row of your file."
		);
	});

	it("names a row without title by its position", () => {
		const row: LibraryImportRow = libraryImportRow({
			title: "",
			position: 12
		});

		expect(rowTitle(row)).toBe("Row 12");
	});

	it.each(["queued", "running", "undone"] as const)(
		"offers neither retry nor undo while the import is %s",
		status => {
			expect(canRetryImport(importWith({ status }))).toBe(false);
			expect(canUndoImport(importWith({ status }))).toBe(false);
		}
	);

	it("only lets missing and ambiguous rows be matched, and never after undoing", () => {
		const completed = importWith({});
		const undone = importWith({ status: "undone" });
		const missing = libraryImportRow({ result: "not_found" });

		expect(canMatchRow(completed, missing)).toBe(true);
		expect(canMatchRow(undone, missing)).toBe(false);
		expect(
			canMatchRow(completed, libraryImportRow({ result: "added" }))
		).toBe(false);
	});

	it("formats counts with their noun", () => {
		expect(countOfGames(1)).toBe("1 game");
		expect(countOfGames(1387)).toBe("1,387 games");
	});
});
