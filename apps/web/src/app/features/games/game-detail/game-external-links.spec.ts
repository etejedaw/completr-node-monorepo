import { EXTERNAL_LINK_SOURCES } from "./game-external-links";

const unusableNumericIds = [
	"",
	"   ",
	"hades",
	"463abc",
	"-463",
	"4.63",
	" 463",
	"463 ",
	"4 63",
	"463\n",
	"463/hades",
	"../463",
	"463?ref=x"
];

describe("EXTERNAL_LINK_SOURCES", () => {
	it.each([
		["hltb", "HowLongToBeat", "https://howlongtobeat.com/game/463"],
		["opencritic", "OpenCritic", "https://opencritic.com/game/463/game"],
		["igdb", "IGDB", "https://www.igdb.com/g/cv"],
		["rawg", "RAWG", "https://rawg.io/games/463"],
		["steam", "Steam", "https://store.steampowered.com/app/463"],
		["metacritic", "Metacritic", "https://www.metacritic.com/game/463"]
	])("builds the %s link", (source, label, url) => {
		expect(EXTERNAL_LINK_SOURCES[source].label).toBe(label);
		expect(EXTERNAL_LINK_SOURCES[source].url("463")).toBe(url);
	});

	describe.each(["hltb", "opencritic", "igdb"])("%s", source => {
		it.each(unusableNumericIds)("returns no url for the id %j", id => {
			expect(EXTERNAL_LINK_SOURCES[source].url(id)).toBeNull();
		});
	});
});
