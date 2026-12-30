import { IMPORT_FILE_MAX_BYTES, importFileProblem } from "./import-file";

function fileOf(bytes: number, name = "library.csv", type = "text/csv") {
	return new File([new Uint8Array(bytes)], name, { type });
}

describe("importFileProblem", () => {
	it("accepts a CSV of exactly 1 MB and rejects one byte more", () => {
		expect(importFileProblem(fileOf(IMPORT_FILE_MAX_BYTES))).toBeNull();
		expect(importFileProblem(fileOf(IMPORT_FILE_MAX_BYTES + 1))).toContain(
			"larger than 1 MB"
		);
	});

	it("accepts the CSV type Windows gives when Excel is installed", () => {
		const file = fileOf(10, "LIBRARY.CSV", "application/vnd.ms-excel");

		expect(importFileProblem(file)).toBeNull();
	});

	it("rejects other files and empty ones", () => {
		expect(
			importFileProblem(fileOf(10, "photo.png", "image/png"))
		).toContain("isn't a CSV");
		expect(importFileProblem(fileOf(0))).toContain("empty");
	});
});
