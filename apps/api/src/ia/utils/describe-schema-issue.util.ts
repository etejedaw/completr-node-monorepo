import { type z } from "zod";

import { readValueAtPath } from "./read-value-at-path.util";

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
	return `${formatIssuePath(issue.path)} has ${value.trim().length} characters and the maximum is ${String(issue.maximum)}`;
}

export function describeSchemaIssue(issue: z.core.$ZodIssue, root: unknown) {
	if (issue.code === "too_big") {
		const overflow = describeLengthOverflow(issue, root);
		if (overflow) return overflow;
	}
	return `${formatIssuePath(issue.path)}: ${issue.message}`;
}
