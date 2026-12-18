export function readValueAtPath(
	root: unknown,
	path: readonly PropertyKey[]
): unknown {
	let current: unknown = root;
	for (const segment of path) {
		if (typeof current !== "object" || current === null) return undefined;
		current = (current as Record<PropertyKey, unknown>)[segment];
	}
	return current;
}
