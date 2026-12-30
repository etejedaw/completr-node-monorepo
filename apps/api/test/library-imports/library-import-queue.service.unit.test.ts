import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type LibraryImport } from "../../src/library-imports/library-import.model";
import { type LibraryImportQueueDependencies } from "../../src/library-imports/library-imports.interface";
import { createLibraryImportQueue } from "../../src/library-imports/services/library-import-queue.service";
import { eventually } from "../helpers/eventually.helper";
import { recordingLogger } from "../jobs/nightly-external-data.helper";

function queueOf(
	pending: string[],
	overrides: Partial<LibraryImportQueueDependencies> = {}
) {
	const processed: string[] = [];
	const { logger, entries } = recordingLogger();
	const queue = createLibraryImportQueue({
		recoverInterrupted: () => Promise.resolve(0),
		claimNext: () => {
			const id = pending.shift();
			return Promise.resolve(id ? ({ id } as LibraryImport) : null);
		},
		process: ({ id }) => {
			processed.push(id);
			return Promise.resolve();
		},
		recoveryDelayMs: 1,
		logger,
		...overrides
	});
	return { queue, processed, entries };
}

void describe("createLibraryImportQueue", () => {
	void it("processes one import at a time even if it is woken many times", async () => {
		let active = 0;
		let maximumActive = 0;
		const { queue } = queueOf(["a", "b", "c"], {
			process: async () => {
				maximumActive = Math.max(maximumActive, ++active);
				await new Promise(resolve => setImmediate(resolve));
				active--;
			}
		});
		for (let times = 0; times < 5; times++) queue.wake();
		await queue.whenIdle();

		assert.equal(maximumActive, 1);
	});

	void it("picks up an import that arrives while it finishes", async () => {
		const pending = ["a"];
		const { queue, processed } = queueOf(pending);
		queue.wake();
		await Promise.resolve();
		pending.push("b");
		queue.wake();
		await queue.whenIdle();

		assert.deepEqual(processed, ["a", "b"]);
	});

	void it("recovers the interrupted imports before claiming at startup", async () => {
		const pending: string[] = [];
		const { queue, processed } = queueOf(pending, {
			recoverInterrupted: () => Promise.resolve(pending.push("old"))
		});
		queue.recover();
		await queue.whenIdle();

		assert.deepEqual(processed, ["old"]);
	});

	void it("tries again by itself after the database fails", async () => {
		let failures = 2;
		const { queue, processed } = queueOf(["a"], {
			recoverInterrupted: () =>
				failures-- > 0
					? Promise.reject(new Error("database down"))
					: Promise.resolve(0)
		});
		queue.recover();

		await eventually(async () => {
			await queue.whenIdle();
			assert.deepEqual(processed, ["a"]);
		});
	});

	void it("does not start another import after it stops", async () => {
		const { queue, processed } = queueOf(["a", "b"], {
			process: ({ id }) => {
				processed.push(id);
				queue.stop();
				return Promise.resolve();
			}
		});
		queue.wake();
		await queue.whenIdle();
		queue.wake();
		await queue.whenIdle();

		assert.deepEqual(processed, ["a"]);
	});
});
