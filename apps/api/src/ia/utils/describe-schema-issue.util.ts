import { type z } from "zod";

import { readValueAtPath } from "./read-value-at-path.util";

const REWRITE_TARGET_RATIO = 0.75;

function formatIssuePath(path: readonly PropertyKey[]): string {
	return path.map(String).join(".") || "(root)";
}

function describeLengthOverflow(
	issue: z.core.$ZodIssueTooBig,
	root: unknown
): string | null {
	if (issue.origin !== "string") return null;
	const value = readValueAtPath(root, issue.path);
	if (typeof value !== "string") return null;
	const target = Math.floor(Number(issue.maximum) * REWRITE_TARGET_RATIO);
	return `${formatIssuePath(issue.path)} has ${value.trim().length} characters and the maximum is ${String(issue.maximum)}, so aim for ${target}`;
}

export function describeSchemaIssue(issue: z.core.$ZodIssue, root: unknown) {
	if (issue.code === "too_big") {
		const overflow = describeLengthOverflow(issue, root);
		if (overflow) return overflow;
	}
	return `${formatIssuePath(issue.path)}: ${issue.message}`;
}

export function describeSchemaIssueToModel(
	issue: z.core.$ZodIssue,
	root: unknown
): string {
	const description = describeSchemaIssue(issue, root);
	const value = readValueAtPath(root, issue.path);
	const isNestedText = issue.path.length > 1 && typeof value === "string";
	return isNestedText
		? `${description}. Rewrite this text: ${JSON.stringify(value.trim())}`
		: description;
}
