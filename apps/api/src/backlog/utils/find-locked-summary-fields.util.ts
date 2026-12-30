import { COMPILATION_SUMMARY_EDITABLE_FIELDS } from "../backlog.constants";

export function findLockedSummaryFields(changes: object) {
	return Object.entries(changes)
		.filter(([, value]) => value !== undefined)
		.map(([field]) => field)
		.filter(field => !COMPILATION_SUMMARY_EDITABLE_FIELDS.includes(field));
}
