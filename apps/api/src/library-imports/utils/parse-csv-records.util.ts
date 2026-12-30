const QUOTE = '"';
const COMMA = ",";
const LINE_FEED = "\n";
const CARRIAGE_RETURN = "\r";

function findUnquotedFieldEnd(text: string, start: number) {
	let end = start;
	while (
		end < text.length &&
		text[end] !== COMMA &&
		text[end] !== LINE_FEED &&
		text[end] !== CARRIAGE_RETURN
	)
		end++;
	return end;
}

function readQuotedField(text: string, start: number) {
	let value = "";
	let cursor = start + 1;
	for (;;) {
		const quoteAt = text.indexOf(QUOTE, cursor);
		if (quoteAt === -1) return null;
		value += text.slice(cursor, quoteAt);
		if (text[quoteAt + 1] !== QUOTE) return { value, end: quoteAt + 1 };
		value += QUOTE;
		cursor = quoteAt + 2;
	}
}

function readField(text: string, start: number) {
	if (text[start] === QUOTE) return readQuotedField(text, start);
	const end = findUnquotedFieldEnd(text, start);
	return { value: text.slice(start, end), end };
}

function isBlankRecord(record: string[]) {
	return record.length === 1 && record[0]!.trim() === "";
}

export function parseCsvRecords(text: string): string[][] | null {
	const records: string[][] = [];
	let record: string[] = [];
	let cursor = 0;

	function finishRecord() {
		if (!isBlankRecord(record)) records.push(record);
		record = [];
	}

	while (cursor < text.length) {
		const field = readField(text, cursor);
		if (!field) return null;
		record.push(field.value);
		cursor = field.end;

		const separator = text[cursor];
		if (separator === COMMA) {
			cursor++;
			if (cursor === text.length) record.push("");
			continue;
		}
		if (separator === CARRIAGE_RETURN && text[cursor + 1] === LINE_FEED)
			cursor += 2;
		else if (separator === CARRIAGE_RETURN || separator === LINE_FEED)
			cursor++;
		else if (separator !== undefined) return null;
		finishRecord();
	}
	if (record.length > 0) finishRecord();
	return records;
}
