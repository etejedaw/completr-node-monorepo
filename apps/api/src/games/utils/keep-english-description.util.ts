const ENGLISH_HEADERS = new Set(["english", "inglés"]);

const FOREIGN_HEADERS = new Set([
	"español",
	"español (españa)",
	"español (latinoamérica)",
	"castellano",
	"spanish",
	"français",
	"french",
	"deutsch",
	"german",
	"italiano",
	"italian",
	"português",
	"português (brasil)",
	"português do brasil",
	"portuguese",
	"nederlands",
	"dutch",
	"polski",
	"polish",
	"türkçe",
	"turkish",
	"русский",
	"russian",
	"українська",
	"ukrainian",
	"日本語",
	"japanese",
	"한국어",
	"korean",
	"中文",
	"简体中文",
	"繁體中文",
	"繁体中文",
	"chinese",
	"simplified chinese",
	"traditional chinese",
	"العربية",
	"arabic",
	"ไทย",
	"thai"
]);

const ENGLISH_STOPWORDS = new Set(
	"the and of to is are you your with this that for from it will have".split(
		" "
	)
);

const FOREIGN_STOPWORDS = new Set(
	(
		"el la los las que y en una por con para del al su tu es se " +
		"le les et des est dans vous pour avec une sur " +
		"der und das ist mit ein eine den zu nicht sie du " +
		"il che di gli della per sono nel " +
		"não uma com em seu você dos " +
		"het een van je met voor " +
		"się nie jest na przez oraz ve bir bu için"
	).split(" ")
);

const MAX_HEADER_LINE_LENGTH = 40;
const MIN_FOREIGN_BLOCK_LENGTH = 40;
const MIN_STOPWORD_MATCHES = 2;
const MIN_FOREIGN_STOPWORD_RATIO = 0.1;
const MIN_NON_LATIN_LETTER_RATIO = 0.3;

// Matches a whole line used as a header, such as "English↴", "[Español]" or "中文："
const HEADER_DECORATION = /^[[(【]?\s*(.*?)\s*[\])】]?\s*[:：↴↓⬇]*$/u;

function toLanguageName(line: string) {
	const candidate = line.normalize("NFC").trim();
	if (candidate.length > MAX_HEADER_LINE_LENGTH) return null;
	const name = HEADER_DECORATION.exec(candidate)?.[1];
	const lowered = name?.toLowerCase() ?? "";
	return ENGLISH_HEADERS.has(lowered) || FOREIGN_HEADERS.has(lowered)
		? lowered
		: null;
}

function countStopwords(words: string[], stopwords: Set<string>) {
	return words.filter(word => stopwords.has(word)).length;
}

function toWords(text: string) {
	return text.toLowerCase().match(/\p{L}+/gu) ?? [];
}

function isMostlyNonLatin(text: string) {
	const letters = text.match(/\p{L}/gu) ?? [];
	const nonLatin = letters.filter(
		letter => !/\p{Script=Latin}/u.test(letter)
	);
	return nonLatin.length > letters.length * MIN_NON_LATIN_LETTER_RATIO;
}

function looksForeign(text: string) {
	if (isMostlyNonLatin(text)) return true;
	const words = toWords(text);
	const foreign = countStopwords(words, FOREIGN_STOPWORDS);
	return (
		foreign >= MIN_STOPWORD_MATCHES &&
		foreign >= words.length * MIN_FOREIGN_STOPWORD_RATIO &&
		foreign > countStopwords(words, ENGLISH_STOPWORDS)
	);
}

function looksEnglish(text: string) {
	const words = toWords(text);
	const english = countStopwords(words, ENGLISH_STOPWORDS);
	return (
		!isMostlyNonLatin(text) &&
		english >= MIN_STOPWORD_MATCHES &&
		english > countStopwords(words, FOREIGN_STOPWORDS)
	);
}

function findHeaders(lines: string[]) {
	const filled = lines
		.map((line, index) => ({ index, name: toLanguageName(line), line }))
		.filter(({ line }) => line.trim() !== "");
	return filled.flatMap(({ index, name }, position) => {
		const isListItem = Boolean(
			filled[position - 1]?.name || filled[position + 1]?.name
		);
		return name && !isListItem
			? [{ index, isEnglish: ENGLISH_HEADERS.has(name) }]
			: [];
	});
}

function cutForeignBlocks(description: string) {
	const lines = description.split(/\r?\n/);
	const headers = findHeaders(lines);
	const blocks = headers.map(({ index, isEnglish }, position) => {
		const body = lines.slice(index + 1, headers[position + 1]?.index);
		const text = body.join("\n").trim();
		const isForeign =
			!isEnglish &&
			text.length >= MIN_FOREIGN_BLOCK_LENGTH &&
			looksForeign(text);
		return { index, isEnglish, isForeign, body, text };
	});

	const preamble = lines.slice(0, headers[0]?.index);
	const preambleText = preamble.join("\n").trim();
	const isPreambleForeign = looksForeign(preambleText);
	const hasForeignText =
		blocks.some(block => block.isForeign) ||
		(isPreambleForeign &&
			blocks.some(block => block.isEnglish && looksEnglish(block.text)));
	const hasEnglishText =
		looksEnglish(preambleText) ||
		blocks.some(block => block.isEnglish && /\p{L}/u.test(block.text));
	if (!hasForeignText || !hasEnglishText) return description;

	const kept = isPreambleForeign ? [] : [...preamble];
	let isInsideForeignBlock = false;
	for (const block of blocks) {
		if (block.isEnglish) isInsideForeignBlock = false;
		if (block.isForeign) isInsideForeignBlock = true;
		if (isInsideForeignBlock) continue;
		const header = block.isEnglish ? [] : [lines[block.index] ?? ""];
		kept.push(...header, ...block.body);
	}

	const result = kept
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return result === "" ? description : result;
}

export function keepEnglishDescription(description: string): string {
	const result = cutForeignBlocks(description);
	return result.length < description.length
		? keepEnglishDescription(result)
		: description;
}
