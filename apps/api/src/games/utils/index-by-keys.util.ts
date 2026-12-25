export function indexByKeys<T>(
	items: readonly T[],
	keysOf: (item: T) => readonly string[]
): Map<string, T[]> {
	const index = new Map<string, T[]>();
	for (const item of items) {
		for (const key of new Set(keysOf(item)))
			index.set(key, [...(index.get(key) ?? []), item]);
	}
	return index;
}
