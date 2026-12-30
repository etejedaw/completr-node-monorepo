import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { rawgToGameMapper } from "../../../src/games/mappers/rawg-to-game.mapper";
import { keepEnglishDescription } from "../../../src/games/utils/keep-english-description.util";
import { type RawgGameDetail } from "../../../src/rawg/rawg.interface";

const ENGLISH =
	"When a young street hustler gets entangled with the criminal underworld, they must pull off a series of dangerous heists to survive.";
const SPANISH =
	"Cuando un joven delincuente se ve envuelto con lo peor del mundo criminal, los tres tienen que dar una serie de golpes para sobrevivir en una ciudad.";
const FRENCH =
	"Quand un jeune voyou se retrouve mêlé à la pègre, les trois héros doivent monter des braquages pour survivre dans une ville sans pitié.";
const GERMAN =
	"Erkunde eine riesige Welt mit mehr als 80 Stunden und entdecke acht Regionen, von den Tiefen des Ozeans bis zu einer Insel, die du mit der ganzen Familie besuchst.";
const RUSSIAN =
	"Молодой уличный грабитель оказывается втянут в преступный мир и должен провернуть серию дерзких ограблений.";

const HAUNTED_ENGLISH = `My relatives were taken by monsters, I'll have to go save them!
English↴
Controls:
<- -> --> Move.
P -----> Pause.
Oh no! Los monstuos se llevaron a mis parientes...
Español↴
Controles:
<- -> --> Moverse por el castillo.
P -----> Pausa para los jugadores que quieren descansar.`;

function assertUntouched(description: string) {
	assert.equal(keepEnglishDescription(description), description);
}

function assertKeeps(description: string, expected: string) {
	const result = keepEnglishDescription(description);
	assert.equal(result, expected);
	assert.equal(keepEnglishDescription(result), result);
}

void describe("keepEnglishDescription", () => {
	void it("cuts from a Spanish header after the English text", () => {
		assertKeeps(`${ENGLISH}\n\nEspañol\n${SPANISH}`, ENGLISH);
	});

	void it("keeps the introduction and the English block", () => {
		assertKeeps(
			HAUNTED_ENGLISH,
			`My relatives were taken by monsters, I'll have to go save them!
Controls:
<- -> --> Move.
P -----> Pause.
Oh no! Los monstuos se llevaron a mis parientes...`
		);
	});

	void it("keeps the English block wherever it is", () => {
		assertKeeps(`Español\n${SPANISH}\nEnglish\n${ENGLISH}`, ENGLISH);
		assertKeeps(
			`English:\r\n${ENGLISH}\r\n[Français]\r\n${FRENCH}\r\nРусский\r\n${RUSSIAN}`,
			ENGLISH
		);
		assertKeeps(`${SPANISH}\nENGLISH\n${ENGLISH}`, ENGLISH);
		assertKeeps(`${RUSSIAN}\nEnglish↴\n${ENGLISH}`, ENGLISH);
	});

	void it("leaves enumerations of supported languages", () => {
		assertUntouched(
			`Play in 16 different languages!\nEnglish, 한국어, 日本語, Deutsch, Français, Español`
		);
		assertUntouched(
			`${ENGLISH}\nLanguages:\nEnglish\nFrench\n\nDeutsch\n${SPANISH}`
		);
	});

	void it("leaves English sections titled with a language name", () => {
		assertUntouched(
			`${ENGLISH}\nGerman\nTiger tanks, Panzer IV, heavy machine guns and armored cars.\nRussian\n${ENGLISH}`
		);
	});

	void it("leaves descriptions without English", () => {
		assertUntouched(`Español\n${SPANISH}`);
		assertUntouched(`${SPANISH}\nFrançais\n${FRENCH}`);
		assertUntouched(`Grand Game\nРусский\n${RUSSIAN}`);
	});

	void it("cuts from a translated Steam heading glued to its text", () => {
		assertKeeps(`${ENGLISH}\n\nInfos zum Spiel  ${GERMAN}`, ENGLISH);
		assertKeeps(`${ENGLISH}\r\nINFOS ZUM SPIEL\r\n${GERMAN}`, ENGLISH);
		assertKeeps(`${ENGLISH}\nAcerca del juego${SPANISH}`, ENGLISH);
		assertKeeps(`${ENGLISH}\nÀ propos du jeu${FRENCH}`, ENGLISH);
		assertKeeps(`${ENGLISH}\nОб игре${RUSSIAN}`, ENGLISH);
	});

	void it("keeps the English Steam section around translated ones", () => {
		const section = `About the Game${ENGLISH}`;
		assertKeeps(`Infos zum Spiel${GERMAN}\n${section}`, section);
		assertKeeps(`${section}\nInfos zum Spiel${GERMAN}`, section);
		assertKeeps(`${FRENCH}\n${section}`, section);
	});

	void it("leaves translated Steam headings when nothing can be cut", () => {
		assertUntouched(`Infos zum Spiel${GERMAN}`);
		assertUntouched(`${FRENCH}\nÀ propos du jeu${FRENCH}`);
		assertUntouched(`${ENGLISH}\nInfos zum Spiel${ENGLISH}`);
		assertUntouched(`${ENGLISH}\nInfos zum Spiel`);
		assertUntouched(`${ENGLISH} Infos zum Spiel ${GERMAN}`);
		assertUntouched(`Infos zum Spiel${GERMAN}\nAbout the Game${SPANISH}`);
	});

	void it("leaves English promotions full of store links", () => {
		const links =
			"More Games!http://store.steampowered.com/app/491040/Bot_Vice/\nhttp://store.steampowered.com/app/643880/Strikey_Sisters/";
		assertUntouched(`${links}\nAbout the Game${ENGLISH}`);
		assertUntouched(`${ENGLISH}\nAcerca del juego${links}`);
	});

	void it("leaves text without headers", () => {
		assertUntouched(
			"Acerca del juego20 seconds, constantly changing rules, one goal: move or die."
		);
		assertUntouched(`${ENGLISH}\n\n${SPANISH}`);
	});

	void it("survives junk", () => {
		for (const junk of [
			"",
			"   \n\n  ",
			"Español",
			"English\nEspañol\nEnglish",
			`${ENGLISH}\nEspañol`,
			`${ENGLISH}\nEspañol\n???`,
			"[\n]\n:\n↴↴↴",
			"English\n".repeat(5000)
		]) {
			assertUntouched(junk);
		}
	});

	void it(
		"skips a huge line of inner spaces quickly",
		{ timeout: 1000 },
		() => {
			const startedAt = performance.now();

			assertUntouched(`a${" ".repeat(20000)}b`);

			assert.ok(performance.now() - startedAt < 1000);
		}
	);

	void it("is applied by the RAWG mapper", () => {
		const detail = {
			name: "Game",
			description_raw: `${ENGLISH}\nEspañol\n${SPANISH}`,
			platforms: [],
			genres: [],
			ratings: [],
			tags: []
		} as unknown as RawgGameDetail;

		assert.equal(rawgToGameMapper(detail).game.description, ENGLISH);
		assert.equal(
			rawgToGameMapper({ ...detail, description_raw: null }).game
				.description,
			undefined
		);
	});
});
