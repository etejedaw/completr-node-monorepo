export function lastPageOffset(total: number, pageSize: number): number {
	return Math.max(0, Math.ceil(total / pageSize) - 1) * pageSize;
}
