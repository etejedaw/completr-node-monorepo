import {
	type LibraryImport,
	type LibraryImportRow,
	type LibraryImportRowResult
} from "../../../core/models";
import {
	canMatchRow,
	canRetryImport,
	canUndoImport,
	countOfGames,
	importResultDisplay,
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

		expect(rowExplanation("library", pack)).toContain(
			"pack with several games"
		);
		expect(rowExplanation("library", miss)).toContain("couldn't match");
	});

	it("falls back to the result when the reason is unknown", () => {
		const row = libraryImportRow({
			result: "invalid",
			reason: "constructor"
		});

		expect(rowExplanation("library", row)).toBe(
			"We couldn't read this row of your file."
		);
	});

	it("names the place where each type of import puts its games", () => {
		const owned = libraryImportRow({ result: "already_owned" });

		expect(importResultDisplay("library", "already_owned").label).toBe(
			"Already on My Shelf"
		);
		expect(importResultDisplay("wishlist", "already_owned").label).toBe(
			"Already on Want to Get"
		);
		expect(rowExplanation("wishlist", owned)).toContain("Want to Get");
		for (const result of Object.keys(
			importWith({}).counts
		) as LibraryImportRowResult[])
			expect(
				importResultDisplay("wishlist", result).explanation
			).not.toContain("My Shelf");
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
