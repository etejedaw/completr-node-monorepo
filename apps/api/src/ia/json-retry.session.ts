import { type z } from "zod";

import { type ConversationTurn, type GenerateTextResult } from "./ia.interface";
import {
	type JsonOutcome,
	type LastResortOutcome,
	type SchemaShape
} from "./ia.types";
import {
	buildFieldsCorrection,
	buildUnusableReplyCorrection,
	buildWholeCorrection
} from "./utils/build-json-correction.util";
import {
	describeSchemaIssue,
	describeSchemaIssueToModel
} from "./utils/describe-schema-issue.util";
import {
	buildFieldsSchema,
	readObjectShape
} from "./utils/pick-schema-fields.util";
import { readJsonObject } from "./utils/read-json-object.util";
import { readValueAtPath } from "./utils/read-value-at-path.util";

export class JsonRetrySession<T> {
	readonly failures: string[] = [];
	private readonly shape: SchemaShape | null;
	private readonly accepted: Record<string, unknown> = {};
	private pending: string[];
	private turns: ConversationTurn[] = [];
	private readonly lastResortShape: SchemaShape | null;
	private readonly tolerated: Record<string, unknown> = {};
	private toleratedReply: unknown;

	constructor(
		private readonly schema: z.ZodType<T>,
		private readonly lastResortSchema?: z.ZodType<T>
	) {
		this.shape = readObjectShape(schema);
		this.pending = this.shape ? Object.keys(this.shape) : [];
		this.lastResortShape = lastResortSchema
			? readObjectShape(lastResortSchema)
			: null;
	}

	get nextRequest(): { schema: z.ZodType; turns: ConversationTurn[] } {
		return { schema: this.requestSchema(), turns: [...this.turns] };
	}

	receive(result: GenerateTextResult): JsonOutcome<T> {
		if (result.truncated)
			return this.rejectUnusable("output was truncated");
		const reading = readJsonObject(result.text);
		if (!reading.ok) return this.rejectUnusable(reading.reason);
		if (!this.shape) return this.validateWhole(result.text, reading.value);
		return this.receiveFields(this.shape, result.text, reading.value);
	}

	settle(): LastResortOutcome<T> {
		if (!this.lastResortSchema) return { ok: false };
		const candidate = this.shape
			? { ...this.tolerated, ...this.accepted }
			: this.toleratedReply;
		const lenient = this.lastResortSchema.safeParse(candidate);
		if (!lenient.success) return { ok: false };
		const strict = this.schema.safeParse(lenient.data);
		return {
			ok: true,
			data: lenient.data,
			exceeded: strict.success
				? []
				: this.describeIssues(
						strict.error.issues,
						lenient.data,
						describeSchemaIssue
					)
		};
	}

	private requestSchema(): z.ZodType {
		if (!this.shape || Object.keys(this.accepted).length === 0)
			return this.schema;
		return buildFieldsSchema(this.shape, this.pending);
	}

	private receiveFields(
		shape: SchemaShape,
		text: string,
		reply: Record<string, unknown>
	): JsonOutcome<T> {
		const issues = this.acceptValidFields(shape, reply);
		if (issues.length > 0) return this.reject(text, issues, reply);
		return this.validateWhole(text, { ...this.accepted });
	}

	private acceptValidFields(
		shape: SchemaShape,
		reply: Record<string, unknown>
	): z.core.$ZodIssue[] {
		return this.pending.flatMap(field => {
			const result = shape[field]?.safeParse(reply[field]);
			if (!result) return [];
			if (result.success) {
				if (result.data !== undefined)
					this.accepted[field] = result.data;
				return [];
			}
			return result.error.issues.map(issue => ({
				...issue,
				path: [field, ...issue.path]
			}));
		});
	}

	private validateWhole(
		text: string,
		candidate: Record<string, unknown>
	): JsonOutcome<T> {
		const validation = this.schema.safeParse(candidate);
		if (validation.success) return { ok: true, data: validation.data };
		return this.reject(text, validation.error.issues, candidate);
	}

	private reject(
		text: string,
		issues: z.core.$ZodIssue[],
		root: unknown
	): JsonOutcome<T> {
		const problems = this.describeIssues(issues, root, describeSchemaIssue);
		const problemsForModel = this.describeIssues(
			issues,
			root,
			describeSchemaIssueToModel
		);
		this.failures.push(
			`output does not match the schema: ${problems.join("; ")}`
		);
		this.pending = this.shape
			? this.findRejectedFields(this.shape, issues)
			: [];
		for (const field of this.pending)
			Reflect.deleteProperty(this.accepted, field);
		this.keepTolerable(root);
		const correction = this.shape
			? buildFieldsCorrection(problemsForModel, this.pending)
			: buildWholeCorrection(problemsForModel);
		this.turns.push(
			{ role: "assistant", content: text },
			{ role: "user", content: correction }
		);
		return { ok: false };
	}

	private keepTolerable(root: unknown): void {
		if (!this.shape) {
			if (this.lastResortSchema?.safeParse(root).success)
				this.toleratedReply = root;
			return;
		}
		for (const field of this.pending) {
			const result = this.lastResortShape?.[field]?.safeParse(
				readValueAtPath(root, [field])
			);
			if (result?.success) this.tolerated[field] = result.data;
		}
	}

	private describeIssues(
		issues: z.core.$ZodIssue[],
		root: unknown,
		describe: typeof describeSchemaIssue
	): string[] {
		return [...new Set(issues.map(issue => describe(issue, root)))];
	}

	private findRejectedFields(
		shape: SchemaShape,
		issues: z.core.$ZodIssue[]
	): string[] {
		const fields = Object.keys(shape);
		if (issues.some(issue => issue.path.length === 0)) return fields;
		const rejected = new Set(issues.map(issue => String(issue.path[0])));
		return fields.filter(field => rejected.has(field));
	}

	private rejectUnusable(reason: string): JsonOutcome<T> {
		this.failures.push(reason);
		this.turns.push({
			role: "user",
			content: buildUnusableReplyCorrection(
				reason,
				this.shape ? this.pending : null
			)
		});
		return { ok: false };
	}
}
