import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseCsvRecords } from "../../src/library-imports/utils/parse-csv-records.util";

void describe("parseCsvRecords", () => {
	void it("reads quoted commas, doubled quotes and line breaks", () => {
		assert.deepEqual(
			parseCsvRecords('a,"b, c"\r\n"say ""hi""","two\nlines"\r\n'),
			[
				["a", "b, c"],
				['say "hi"', "two\nlines"]
			]
		);
	});

	void it("accepts every line ending and a missing final one", () => {
		assert.deepEqual(parseCsvRecords("a\nb\rc\r\nd"), [
			["a"],
			["b"],
			["c"],
			["d"]
		]);
	});

	void it("keeps empty fields, also the last one", () => {
		assert.deepEqual(parseCsvRecords('a,,\n,b,""'), [
			["a", "", ""],
			["", "b", ""]
		]);
		assert.deepEqual(parseCsvRecords("a,"), [["a", ""]]);
	});

	void it("skips blank lines", () => {
		assert.deepEqual(parseCsvRecords("\n\na\n  \n\nb\n\n"), [["a"], ["b"]]);
	});

	void it("keeps a quote in the middle of an unquoted field", () => {
		assert.deepEqual(parseCsvRecords('5" floppy,1'), [['5" floppy', "1"]]);
	});

	void it("rejects an unclosed quote and text after a closing quote", () => {
		assert.equal(parseCsvRecords('a,"never closed\nb,c'), null);
		assert.equal(parseCsvRecords('"a"b,c'), null);
	});
});
