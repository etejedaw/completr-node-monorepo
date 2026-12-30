import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, describe, it, mock } from "node:test";

import { sequelize } from "../../src/database/sequelize.database";
import { LibraryImport } from "../../src/library-imports/library-import.model";
import { LibraryImportRow } from "../../src/library-imports/library-import-row.model";
import { type LibraryImportRowResult } from "../../src/library-imports/library-imports.constants";
import { registerLibraryImportDependencies } from "../../src/library-imports/services/library-import-processor.service";
import { whenLibraryImportsIdle } from "../../src/library-imports/services/library-import-queue.service";
import { api } from "../helpers/app.helper";
import { type Account, createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import {
	createSteamPlatform,
	csvOf,
	fakeLookups,
	type ImportBody,
	IMPORTS_PATH,
	latestImport,
	postAction,
	upload
} from "./library-imports.helper";

let owner: Account;

useTestDatabase(async () => {
	await createSteamPlatform();
});

beforeEach(async () => {
	fakeLookups();
	owner = await createUserWithSession();
});

afterEach(async () => {
	await whenLibraryImportsIdle();
	mock.restoreAll();
});

after(() => registerLibraryImportDependencies({}));

function queuedOn(day: number) {
	return new Date(Date.UTC(2026, 0, day));
}

async function seedImport(
	queuedAt: Date,
	results: LibraryImportRowResult[] = [],
	{ id = randomUUID(), account = owner } = {}
) {
	const libraryImport = await LibraryImport.create({
		id,
		userId: account.user.id,
		status: "completed",
		totalRows: results.length,
		queuedAt,
		completedAt: queuedAt
	});
	await LibraryImportRow.bulkCreate(
		results.map((result, index) => ({
			importId: libraryImport.id,
			position: index + 1,
			title: `Game ${index}`,
			result
		}))
	);
	return libraryImport.id;
}

async function seedImports(count: number) {
	const ids = [];
	for (let day = 1; day <= count; day++)
		ids.push(await seedImport(queuedOn(day)));
	return ids.reverse();
}

function getList(query: string | object = {}, account = owner) {
	const path =
		typeof query === "string" ? `${IMPORTS_PATH}?${query}` : IMPORTS_PATH;
	const request = api().get(path).set("Authorization", account.authorization);
	return typeof query === "string" ? request : request.query(query);
}

async function list(query: object = {}, account = owner) {
	const response = await getList(query, account).expect(200);
	return response.body.data as { imports: ImportBody[]; total: number };
}

function getDetail(importId: string, account = owner) {
	return api()
		.get(`${IMPORTS_PATH}/${importId}`)
		.set("Authorization", account.authorization);
}

async function detail(importId: string) {
	const response = await getDetail(importId).expect(200);
	return (response.body.data as { import: ImportBody }).import;
}

function idsOf({ imports }: { imports: ImportBody[] }) {
	return imports.map(({ id }) => id);
}

function sumOfCounts({ counts }: ImportBody) {
	return Object.values(counts).reduce((total, count) => total + count, 0);
}

void describe("import history", () => {
	void it("is empty for a user that never imported", async () => {
		assert.deepEqual(await list(), { imports: [], total: 0 });
	});

	void it("orders by the last time queued and breaks ties by id", async () => {
		const queuedLast = await seedImport(queuedOn(9));
		const lowerId = await seedImport(queuedOn(5), [], {
			id: "00000000-0000-4000-8000-000000000001"
		});
		const higherId = await seedImport(queuedOn(5), [], {
			id: "ffffffff-ffff-4fff-bfff-ffffffffffff"
		});
		const oldest = await seedImport(queuedOn(1));
		await LibraryImport.update(
			{ queuedAt: queuedOn(20) },
			{ where: { id: oldest } }
		);

		assert.deepEqual(idsOf(await list()), [
			oldest,
			queuedLast,
			higherId,
			lowerId
		]);
	});

	void it("paginates with 10 by default and keeps the total", async () => {
		const ids = await seedImports(52);

		const first = await list();
		assert.equal(first.total, 52);
		assert.deepEqual(idsOf(first), ids.slice(0, 10));
		assert.deepEqual(idsOf(await list({ limit: 50 })), ids.slice(0, 50));
		assert.deepEqual(
			idsOf(await list({ limit: 3, offset: 50 })),
			ids.slice(50)
		);
		assert.deepEqual(await list({ offset: 500 }), {
			imports: [],
			total: 52
		});
	});

	void it("rejects invalid limits, offsets and unknown params", async () => {
		const queries = [
			"limit=0",
			"limit=51",
			"limit=-1",
			"limit=1.5",
			"limit=abc",
			"limit=",
			"limit=1&limit=2",
			"limit=999999999999999999999",
			"offset=-1",
			"offset=1.5",
			"offset=abc",
			"offset=1e30",
			"offset=1&offset=2",
			"page=2"
		];
		for (const query of queries) {
			const response = await getList(query);
			assert.equal(response.status, 422, query);
			assert.equal(response.body.type, "COMMON_SCHEMA_INVALID", query);
		}
	});

	void it("shows only the imports of the user", async () => {
		const other = await createUserWithSession();
		const own = await seedImport(queuedOn(1), ["added"]);
		const foreign = await seedImport(queuedOn(2), ["not_found"], {
			account: other
		});

		const mine = await list();
		assert.equal(mine.total, 1);
		assert.deepEqual(idsOf(mine), [own]);
		assert.deepEqual(idsOf(await list({}, other)), [foreign]);
	});

	void it("counts the rows of every import with a single grouped query", async () => {
		const mixed = await seedImport(queuedOn(3), [
			"added",
			"added",
			"not_found",
			"invalid"
		]);
		const withoutRows = await seedImport(queuedOn(2));
		const single = await seedImport(queuedOn(1), ["already_owned"]);
		const query = mock.method(sequelize, "query");

		const { imports } = await list();

		const rowQueries = query.mock.calls.filter(({ arguments: [sql] }) =>
			String(sql).includes('"LibraryImportRows"')
		);
		assert.equal(rowQueries.length, 1);
		assert.deepEqual(
			imports.map(({ id, counts, processedRows }) => ({
				id,
				added: counts.added,
				notFound: counts.not_found,
				invalid: counts.invalid,
				owned: counts.already_owned,
				processedRows
			})),
			[
				{
					id: mixed,
					added: 2,
					notFound: 1,
					invalid: 1,
					owned: 0,
					processedRows: 4
				},
				{
					id: withoutRows,
					added: 0,
					notFound: 0,
					invalid: 0,
					owned: 0,
					processedRows: 0
				},
				{
					id: single,
					added: 0,
					notFound: 0,
					invalid: 0,
					owned: 1,
					processedRows: 1
				}
			]
		);
		assert.ok(
			imports.every(entry => Object.keys(entry.counts).length === 10)
		);
		assert.equal(sumOfCounts(imports[1]!), 0);
	});

	void it("requires a session", async () => {
		const id = await seedImport(queuedOn(1));
		for (const path of [IMPORTS_PATH, `${IMPORTS_PATH}/${id}`]) {
			assert.equal(
				(await api().get(path).set("Authorization", "Bearer nope"))
					.status,
				401
			);
			const anonymous = await api().get(path);
			assert.equal(anonymous.status, 422);
			assert.equal(anonymous.body.type, "AUTH_SCHEMA_INVALID");
		}
	});
});

void describe("one import of the history", () => {
	void it("returns the same object as the list and /latest", async () => {
		const older = await seedImport(queuedOn(1), ["duplicate"]);
		const newer = await seedImport(queuedOn(2), ["added", "ambiguous"]);

		const { imports } = await list();
		const latest = await latestImport(owner.authorization);

		assert.equal(latest.import.id, newer);
		assert.ok(latest.shelf);
		assert.deepEqual(await detail(newer), latest.import);
		assert.deepEqual(await detail(newer), imports[0]);
		assert.deepEqual(await detail(older), imports[1]);
	});

	void it("answers not found for a foreign or missing import", async () => {
		const other = await createUserWithSession();
		const foreign = await seedImport(queuedOn(1), [], { account: other });

		for (const id of [foreign, randomUUID()]) {
			const response = await getDetail(id);
			assert.equal(response.status, 404);
			assert.equal(response.body.type, "LIBRARY_IMPORT_NOT_FOUND");
		}
	});

	void it("rejects ids that are not a UUID", async () => {
		const junk = [
			"1",
			"undefined",
			"null",
			"latest-one",
			"%27%20OR%201%3D1",
			"%00",
			`${randomUUID()}x`,
			"a".repeat(2000)
		];
		for (const id of junk) {
			const response = await getDetail(id);
			assert.equal(response.status, 422, id);
			assert.equal(response.body.type, "COMMON_SCHEMA_INVALID", id);
		}
	});

	void it("survives repeated and out of order reads", async () => {
		const ids = await seedImports(3);

		const [detailFirst, firstList, secondList, detailAgain] =
			await Promise.all([
				detail(ids[2]!),
				list(),
				list(),
				detail(ids[2]!)
			]);

		assert.deepEqual(firstList, secondList);
		assert.deepEqual(detailFirst, detailAgain);
		assert.deepEqual(idsOf(firstList), ids);
	});

	void it("can be read while it is still processing and after being undone", async () => {
		const gate = Promise.withResolvers<void>();
		fakeLookups({
			findGamesOnline: async () => {
				await gate.promise;
				return { matches: new Map(), rawgLookups: 0 };
			}
		});
		const uploaded = await upload(
			owner.authorization,
			csvOf([
				["One", 1],
				["Two", 2]
			])
		);
		const { id } = (uploaded.body.data as { import: ImportBody }).import;

		const running = await detail(id);
		const history = await list();
		gate.resolve();
		await whenLibraryImportsIdle();

		assert.ok(["queued", "running"].includes(running.status));
		assert.equal(running.counts.pending, 2);
		assert.equal(history.total, 1);
		assert.equal(sumOfCounts(history.imports[0]!), 2);

		await postAction(owner.authorization, `${id}/undo`).expect(200);
		assert.equal((await detail(id)).status, "undone");
		assert.equal((await list()).imports[0]?.status, "undone");
	});
});
