import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ServiceError } from "../../src/common/errors/service-error";
import { type LibraryImportType } from "../../src/library-imports/library-imports.constants";
import { readLibraryFile } from "../../src/library-imports/services/library-import-file.service";

function read(text: string, type: LibraryImportType = "library") {
	return readLibraryFile(Buffer.from(text), type);
}

function rejectsWith(
	code: string,
	file: Buffer | string,
	type: LibraryImportType = "library"
) {
	assert.throws(
		() => readLibraryFile(Buffer.from(file as string), type),
		(error: unknown) => error instanceof ServiceError && error.code === code
	);
}

void describe("readLibraryFile", () => {
	void it("ignores the BOM, the column order and the extra columns", () => {
		assert.deepEqual(read("\uFEFFhours,ID,Game\n1.5,620,Portal 2\n"), [
			{
				title: "Portal 2",
				steamId: "620",
				result: "pending",
				reason: null
			}
		]);
	});

	void it("marks rows without a title or a numeric id and repeated ids", () => {
		const rows = read(
			"game,id\n,10\nA,abc\nB,0\nC,-5\nD,1e5\nE,99999999999\nF\nG,10\nG again,10\n"
		);

		assert.deepEqual(
			rows.map(({ result, reason }) => reason ?? result),
			[
				"missing_title",
				"invalid_steam_id",
				"invalid_steam_id",
				"invalid_steam_id",
				"invalid_steam_id",
				"invalid_steam_id",
				"invalid_steam_id",
				"pending",
				"duplicate"
			]
		);
	});

	void it("keeps two games with the same name and different ids", () => {
		assert.deepEqual(
			read("game,id\nPrey,3970\nPrey,480490\n").map(row => row.result),
			["pending", "pending"]
		);
	});

	void it("rejects an empty file and one with only the header", () => {
		for (const file of ["", " \n\n", "\uFEFF", "game,id\n"])
			rejectsWith("LIBRARY_IMPORT_EMPTY_FILE", file);
	});

	void it("rejects files in another format", () => {
		for (const file of [
			'{"game": "Portal"}',
			"name,appid\nPortal,400\n",
			"PK\u0003\u0004\0\0",
			'game,id\n"Portal,400\n',
			Buffer.from([0xff, 0xfe, 0x67, 0x00])
		])
			rejectsWith("LIBRARY_IMPORT_INVALID_FILE", file);
	});

	void it("reads the wishlist file with prices and symbols in the titles", () => {
		const rows = read(
			"game,id,rank,added,price,discount,metascore,userscore,wilsonscore,sdbrating,userscore_count,release_date\nShovel Knight: Treasure Trove,250760,1,2014-07-03,27.99,30%,85,95,95,92,10189,2014-06-26\nSouth Park™: The Fractured But Whole™,488790,13,2024-10-10,8.99,70%,,83,83,81,17818,2017-10-16\nDeus Ex Remastered,3131640,23,2025-09-26,,,,,,,,\n",
			"wishlist"
		);

		assert.deepEqual(
			rows.map(({ title, steamId, result }) => [title, steamId, result]),
			[
				["Shovel Knight: Treasure Trove", "250760", "pending"],
				["South Park™: The Fractured But Whole™", "488790", "pending"],
				["Deus Ex Remastered", "3131640", "pending"]
			]
		);
	});

	void it("rejects a file of the other type and accepts one that could be either", () => {
		const library = "game,id,hours,last_played\nPortal,400,1,\n";
		const wishlist = "game,id,Rank,Added\nPortal,400,1,2020-01-01\n";

		rejectsWith("LIBRARY_IMPORT_TYPE_MISMATCH", library, "wishlist");
		rejectsWith("LIBRARY_IMPORT_TYPE_MISMATCH", wishlist, "library");
		for (const type of ["library", "wishlist"] as const) {
			assert.equal(read("game,id\nPortal,400\n", type).length, 1);
			assert.equal(
				read("game,id,hours,rank\nPortal,400,1,1\n", type).length,
				1
			);
		}
	});

	void it("accepts 5000 games and rejects 5001", () => {
		const file = (count: number) =>
			`game,id\n${Array.from({ length: count }, (_, index) => `Game,${index + 1}`).join("\n")}`;

		assert.equal(read(file(5000)).length, 5000);
		rejectsWith("LIBRARY_IMPORT_TOO_MANY_ROWS", file(5001));
	});

	void it("cuts titles that do not fit in the log", () => {
		assert.equal(
			read(`game,id\n${"x".repeat(900)},1`)[0]?.title.length,
			300
		);
	});
});
