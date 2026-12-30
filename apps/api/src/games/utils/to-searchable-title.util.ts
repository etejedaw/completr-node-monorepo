const TRADEMARK_SYMBOLS = /[™®©]/g;
const WHITESPACE_RUNS = /\s+/g;

export function toSearchableTitle(title: string) {
	return title
		.replace(TRADEMARK_SYMBOLS, " ")
		.replace(WHITESPACE_RUNS, " ")
		.trim();
}
