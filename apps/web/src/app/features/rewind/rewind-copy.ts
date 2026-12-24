import {
	type RewindLanguage,
	type RewindTotals
} from "../../core/models/rewind.model";
import { type RewindCopy, type RewindPremiumLabels } from "./rewind-copy.model";

export const MIN_REWIND_YEAR = 2000;
export const MAX_REWIND_YEAR = 2100;
export const DEFAULT_REWIND_LANGUAGE: RewindLanguage = "en";

const LOCALE: Record<RewindLanguage, string> = {
	en: "en-US",
	es: "es"
};

function englishPlural(count: number, singular: string, plural: string) {
	return `${count} ${count === 1 ? singular : plural}`;
}

function spanishPlural(count: number, singular: string, plural: string) {
	return `${formatRewindNumber(count, "es")} ${count === 1 ? singular : plural}`;
}

const ENGLISH_PREMIUM_LABELS: RewindPremiumLabels = {
	premium: "Premium",
	gift: "Gift"
};

const SPANISH_PREMIUM_LABELS: RewindPremiumLabels = {
	premium: "Premium",
	gift: "Regalo"
};

const ENGLISH: RewindCopy = {
	locale: LOCALE.en,
	dayMonthStyle: "short",
	page: {
		ownerEyebrow: "Your Rewind",
		visitorEyebrow: username => `@${username}'s Rewind`,
		share: "Share",
		year: "Year",
		yearHeading: "Rewind year",
		results: "Results",
		highlights: "Highlights",
		gameOfTheYear: "Your game of the year",
		visitorGameOfTheYear: username => `@${username}'s game of the year`,
		shareHeadline: year => `Your ${year}, ready for your stories`,
		visitorShareHeadline: (username, year) =>
			`Share @${username}'s ${year} Rewind`,
		shareDescription:
			"Two images and a link so your friends can see your year.",
		finishedIn: year => `Finished in ${year}`,
		closedIn: year => `Closed in ${year}`,
		moreRewinds: "More Rewinds",
		seeAll: "See all",
		loading: "Loading Rewind",
		privateTitle: "This Rewind is private",
		notAvailableTitle: "This Rewind isn't available",
		notAvailableMessage:
			"Each Rewind opens with its season and only exists for years with games started or finished.",
		seeAllRewinds: "See all Rewinds",
		notGeneratedTitle: "This Rewind hasn't been generated yet",
		notGeneratedMessage:
			"Generate it from your profile. Until then, nobody else can see this year.",
		backToProfile: "Go to your profile",
		generateRewind: "Generate your Rewind",
		failedTitle: "Couldn't load this Rewind",
		failedMessage: "Check your connection and try again.",
		tryAgain: "Try again"
	},
	summary: {
		played: "played",
		finished: "finished",
		abandoned: "left behind",
		started: "started",
		game: count => englishPlural(count, "game", "games"),
		participle: verb => verb,
		and: "and",
		empty: "No games this year."
	},
	tally: {
		played: "Played",
		finished: "Finished",
		abandoned: "Left behind",
		hoursPlayed: "Hours played",
		platinums: "Platinums",
		finishRate: "Finish rate",
		averageRating: "Average rating",
		outOf: (value, scale) => `${value} out of ${scale}`
	},
	highlights: {
		topRated: "Top rated",
		ratedOutOf: rating => `Rated ${rating} out of 5`,
		bestValue: "Best value",
		bestValueHint: "Highest score per hour you played",
		firstOfYear: "First of the year",
		lastOfYear: "Last of the year",
		longest: "Longest",
		fastest: "Fastest",
		hoursSuffix: isEstimate => (isEstimate ? "h est." : "h"),
		longestStreak: "Longest streak",
		monthsInARow: " months in a row",
		busiestMonth: "Busiest month",
		gamesFinished: count =>
			`${englishPlural(count, "game", "games")} finished`,
		topGenres: "Top genres",
		topTags: "Top tags",
		platforms: "Platforms",
		classic: "The classic",
		releasedIn: year => `Released in ${year}`,
		games: count => englishPlural(count, "game", "games"),
		runs: count => englishPlural(count, "run", "runs")
	},
	timeline: {
		abandonedGames: count => `${count} abandoned`,
		abandonedGameLabel: (title, date) => `${title}, ${date}, abandoned`,
		abandonedBadge: "Abandoned",
		platinumGameLabel: (title, date) => `${title}, ${date}, platinum`,
		platinumBadge: "Platinum"
	},
	platinums: {
		inTheYear: "Platinums this year",
		dateRange: (from, to) => `${from} to ${to}`,
		gameLabel: (title, date) => `${title}, platinum on ${date}`
	},
	aiRecap: {
		heading: "AI recap",
		premiumLabels: ENGLISH_PREMIUM_LABELS,
		insights: "Insights",
		insightKinds: {
			"taste-vs-critics": "Taste vs. critics",
			"genre-pattern": "Genre pattern",
			"seasonal-rhythm": "Seasonal rhythm",
			"finish-discipline": "Finish discipline",
			"long-vs-short": "Game length",
			"platform-habit": "Platform habit",
			"backlog-comeback": "Backlog comeback"
		},
		funFact: "Fun fact",
		nextYearChallenge: year => `Your ${year} challenge`
	},
	premiumStats: {
		heading: "Premium stats",
		premiumLabels: ENGLISH_PREMIUM_LABELS,
		hoursByMonth: "Your year's rhythm",
		hoursByMonthHint: "Hours played each month",
		hours: "Hours",
		month: "Month",
		tasteVsCritics: "You vs. the critics",
		tasteVsCriticsHint:
			"Right of the line: you liked it more than the critics",
		game: "Game",
		yourRating: "You",
		critics: "Critics",
		gap: "Gap",
		likedMore: "You liked it more",
		likedLess: "You liked it less",
		agreed: "Same as the critics",
		backlogFlow: "Did your backlog grow or shrink?",
		backlogFlowHint: "Games added vs. games finished each month",
		added: "Added",
		finished: "Finished",
		netBalance: "Net balance",
		backlogGrew: count =>
			`Your backlog grew by ${englishPlural(count, "game", "games")}`,
		backlogShrank: count =>
			`Your backlog shrank by ${englishPlural(count, "game", "games")}`,
		backlogEven: "You finished as many games as you added",
		genreShare: "Genre share",
		genreShareHint: "How your games split across genres",
		moreGenres: count => `${count} more genres`,
		genre: "Genre",
		games: "Games",
		share: "Share"
	},
	yearMix: {
		heading: "More of your year",
		gameLength: "How long were your games?",
		gameLengthHint: "Finished games by hours played",
		lengthRanges: {
			"under-5": "Under 5 h",
			"5-15": "5 to 15 h",
			"15-30": "15 to 30 h",
			"over-30": "Over 30 h"
		},
		length: "Length",
		withoutHours: count => `${count} without hours`,
		releaseDecades: "Release decades",
		releaseDecadesHint: "Finished games by the year they came out",
		decade: "Decade",
		decadeLabel: decade => `${decade}s`,
		topDecade: label => `Most came from the ${label}`,
		withoutRelease: count => `${count} without a release date`,
		games: "Games",
		share: "Share"
	}
};

const SPANISH: RewindCopy = {
	locale: LOCALE.es,
	dayMonthStyle: "long",
	page: {
		ownerEyebrow: "Tu Rewind",
		visitorEyebrow: username => `Rewind de @${username}`,
		share: "Compartir",
		year: "Año",
		yearHeading: "Año del Rewind",
		results: "Resultados",
		highlights: "Lo más destacado",
		gameOfTheYear: "Tu juego del año",
		visitorGameOfTheYear: username => `El juego del año de @${username}`,
		shareHeadline: year => `Tu ${year}, listo para tus historias`,
		visitorShareHeadline: (username, year) =>
			`Comparte el Rewind ${year} de @${username}`,
		shareDescription:
			"Dos imágenes y un enlace para que tus amigos vean tu año.",
		finishedIn: year => `Terminados en ${year}`,
		closedIn: year => `Cerrados en ${year}`,
		moreRewinds: "Más Rewinds",
		seeAll: "Ver todos",
		loading: "Cargando Rewind",
		privateTitle: "Este Rewind es privado",
		notAvailableTitle: "Este Rewind no está disponible",
		notAvailableMessage:
			"Cada Rewind se abre en su temporada y solo existe para años con juegos empezados o terminados.",
		seeAllRewinds: "Ver todos los Rewinds",
		notGeneratedTitle: "Este Rewind todavía no se generó",
		notGeneratedMessage:
			"Genéralo desde tu perfil. Hasta entonces, nadie más puede ver este año.",
		backToProfile: "Ir a tu perfil",
		generateRewind: "Genera tu Rewind",
		failedTitle: "No pudimos cargar este Rewind",
		failedMessage: "Revisa tu conexión e inténtalo de nuevo.",
		tryAgain: "Reintentar"
	},
	summary: {
		played: "jugado",
		finished: "terminado",
		abandoned: "abandonado",
		started: "empezado",
		game: count => spanishPlural(count, "juego", "juegos"),
		participle: (verb, count) => (count === 1 ? verb : `${verb}s`),
		and: "y",
		empty: "Ningún juego este año."
	},
	tally: {
		played: "Jugados",
		finished: "Terminados",
		abandoned: "Abandonados",
		hoursPlayed: "Horas jugadas",
		platinums: "Platinos",
		finishRate: "Tasa de finalización",
		averageRating: "Nota promedio",
		outOf: (value, scale) => `${value} de ${scale}`
	},
	highlights: {
		topRated: "Mejor calificado",
		ratedOutOf: rating =>
			`Calificado con ${formatRewindNumber(rating, "es")} de 5`,
		bestValue: "Mejor ratio",
		bestValueHint: "Más puntaje por cada hora jugada",
		firstOfYear: "El primero del año",
		lastOfYear: "El último del año",
		longest: "El más largo",
		fastest: "El más corto",
		hoursSuffix: isEstimate => (isEstimate ? "h aprox." : "h"),
		longestStreak: "Racha más larga",
		monthsInARow: " meses seguidos",
		busiestMonth: "Mes más intenso",
		gamesFinished: count =>
			count === 1
				? `${spanishPlural(count, "juego", "juegos")} terminado`
				: `${spanishPlural(count, "juego", "juegos")} terminados`,
		topGenres: "Géneros favoritos",
		topTags: "Tags más usados",
		platforms: "Plataformas",
		classic: "El más clásico",
		releasedIn: year => `Lanzado en ${year}`,
		games: count => spanishPlural(count, "juego", "juegos"),
		runs: count => spanishPlural(count, "partida", "partidas")
	},
	timeline: {
		abandonedGames: count =>
			spanishPlural(count, "abandonado", "abandonados"),
		abandonedGameLabel: (title, date) => `${title}, ${date}, abandonado`,
		abandonedBadge: "Abandonado",
		platinumGameLabel: (title, date) => `${title}, ${date}, platinado`,
		platinumBadge: "Platino"
	},
	platinums: {
		inTheYear: "Platinos del año",
		dateRange: (from, to) => `Del ${from} al ${to}`,
		gameLabel: (title, date) => `${title}, platino el ${date}`
	},
	aiRecap: {
		heading: "Resumen con IA",
		premiumLabels: SPANISH_PREMIUM_LABELS,
		insights: "Hallazgos",
		insightKinds: {
			"taste-vs-critics": "Tu gusto vs. la crítica",
			"genre-pattern": "Tus géneros",
			"seasonal-rhythm": "Tu ritmo del año",
			"finish-discipline": "Disciplina para terminar",
			"long-vs-short": "Duración de tus juegos",
			"platform-habit": "Tu plataforma",
			"backlog-comeback": "Rescates del backlog"
		},
		funFact: "Dato curioso",
		nextYearChallenge: year => `Tu reto para ${year}`
	},
	premiumStats: {
		heading: "Estadísticas Premium",
		premiumLabels: SPANISH_PREMIUM_LABELS,
		hoursByMonth: "El ritmo de tu año",
		hoursByMonthHint: "Horas jugadas cada mes",
		hours: "Horas",
		month: "Mes",
		tasteVsCritics: "Tú vs. la crítica",
		tasteVsCriticsHint:
			"A la derecha de la línea: te gustó más que a la crítica",
		game: "Juego",
		yourRating: "Tú",
		critics: "Crítica",
		gap: "Diferencia",
		likedMore: "Te gustó más",
		likedLess: "Te gustó menos",
		agreed: "Igual que la crítica",
		backlogFlow: "¿Tu backlog creció o se achicó?",
		backlogFlowHint: "Juegos agregados vs. terminados cada mes",
		added: "Agregados",
		finished: "Terminados",
		netBalance: "Balance del año",
		backlogGrew: count =>
			`Tu backlog creció ${spanishPlural(count, "juego", "juegos")}`,
		backlogShrank: count =>
			`Tu backlog se achicó ${spanishPlural(count, "juego", "juegos")}`,
		backlogEven: "Terminaste tantos juegos como agregaste",
		genreShare: "Reparto por género",
		genreShareHint: "Cómo se repartieron tus juegos entre géneros",
		moreGenres: count => `${count} géneros más`,
		genre: "Género",
		games: "Juegos",
		share: "Porcentaje"
	},
	yearMix: {
		heading: "Más de tu año",
		gameLength: "¿Cuánto duraron tus juegos?",
		gameLengthHint: "Juegos terminados según sus horas",
		lengthRanges: {
			"under-5": "Menos de 5 h",
			"5-15": "De 5 a 15 h",
			"15-30": "De 15 a 30 h",
			"over-30": "Más de 30 h"
		},
		length: "Duración",
		withoutHours: count => `${count} sin horas`,
		releaseDecades: "Décadas de lanzamiento",
		releaseDecadesHint: "Juegos terminados según el año en que salieron",
		decade: "Década",
		decadeLabel: decade =>
			decade < 2000 ? `Años ${decade % 100}` : `Años ${decade}`,
		topDecade: label =>
			`La mayoría salió en los ${label.toLocaleLowerCase("es")}`,
		withoutRelease: count => `${count} sin fecha de lanzamiento`,
		games: "Juegos",
		share: "Porcentaje"
	}
};

export const REWIND_COPY: Record<RewindLanguage, RewindCopy> = {
	en: ENGLISH,
	es: SPANISH
};

export function rewindCopy(
	language: RewindLanguage | null | undefined
): RewindCopy {
	return language && Object.hasOwn(REWIND_COPY, language)
		? REWIND_COPY[language]
		: REWIND_COPY[DEFAULT_REWIND_LANGUAGE];
}

function localeOf(language: RewindLanguage): string {
	return rewindCopy(language).locale;
}

export function parseRewindYear(raw: string | null): number | null {
	if (!raw || !/^\d{4}$/.test(raw)) return null;
	const year = Number(raw);
	return year >= MIN_REWIND_YEAR && year <= MAX_REWIND_YEAR ? year : null;
}

export function countPlayedGames(
	totals: Pick<RewindTotals, "finished" | "abandoned">
): number {
	return totals.finished + totals.abandoned;
}

export function rewindSummarySentence(
	totals: RewindTotals,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	const copy = rewindCopy(language).summary;
	const gamesThat = (verb: string, count: number) =>
		`${copy.game(count)} ${copy.participle(verb, count)}`;
	const { finished, abandoned, started } = totals;

	if (finished > 0 && abandoned > 0) {
		const finishedPhrase = `${formatRewindNumber(finished, language)} ${copy.participle(copy.finished, finished)}`;
		const abandonedPhrase = `${formatRewindNumber(abandoned, language)} ${copy.participle(copy.abandoned, abandoned)}`;
		return `${gamesThat(copy.played, countPlayedGames(totals))}: ${finishedPhrase} ${copy.and} ${abandonedPhrase}.`;
	}
	if (finished > 0) return `${gamesThat(copy.finished, finished)}.`;
	if (abandoned > 0) return `${gamesThat(copy.abandoned, abandoned)}.`;
	if (started > 0) return `${gamesThat(copy.started, started)}.`;
	return copy.empty;
}

function joinWithAnd(parts: string[], and: string): string {
	if (parts.length === 1) return parts[0];
	return `${parts.slice(0, -1).join(", ")} ${and} ${parts.at(-1)}`;
}

function capitalize(text: string, locale: string): string {
	return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

function isMonth(month: number): boolean {
	return Number.isInteger(month) && month >= 1 && month <= 12;
}

function rawMonthName(
	month: number,
	language: RewindLanguage,
	width: "long" | "short"
): string {
	if (!isMonth(month)) return "";
	return new Intl.DateTimeFormat(localeOf(language), {
		month: width,
		timeZone: "UTC"
	})
		.format(new Date(Date.UTC(2000, month - 1, 1)))
		.replace(/\.$/, "");
}

export function monthName(
	month: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return capitalize(
		rawMonthName(month, language, "long"),
		localeOf(language)
	);
}

export function shortMonthName(
	month: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return capitalize(
		rawMonthName(month, language, "short"),
		localeOf(language)
	);
}

export function monthRange(
	fromMonth: number,
	toMonth: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return `${shortMonthName(fromMonth, language)}–${shortMonthName(toMonth, language)}`;
}

export function spokenMonthRange(
	fromMonth: number,
	toMonth: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	if (language === "es") {
		return `${monthName(fromMonth, language)} a ${rawMonthName(toMonth, language, "long")}`;
	}
	return `${monthName(fromMonth, language)} to ${monthName(toMonth, language)}`;
}

export function spokenMonthList(
	months: number[],
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	const names = months
		.filter(isMonth)
		.map((month, index) =>
			index === 0 || language !== "es"
				? monthName(month, language)
				: rawMonthName(month, language, "long")
		);
	if (names.length === 0) return "";
	return joinWithAnd(names, rewindCopy(language).summary.and);
}

export function utcMonth(isoDate: string): number {
	return new Date(isoDate).getUTCMonth() + 1;
}

export function shortDate(
	isoDate: string,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return new Date(isoDate)
		.toLocaleDateString(localeOf(language), {
			month: "short",
			day: "numeric",
			timeZone: "UTC"
		})
		.replace(/\.$/, "");
}

export function formatRewindNumber(
	value: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE,
	fractionDigits: { min: number; max: number } = { min: 0, max: 1 }
): string {
	return new Intl.NumberFormat(localeOf(language), {
		minimumFractionDigits: fractionDigits.min,
		maximumFractionDigits: fractionDigits.max
	}).format(value);
}

export function formatHours(
	hours: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return formatRewindNumber(hours, language);
}

export function formatPercent(
	percent: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return new Intl.NumberFormat(localeOf(language), {
		style: "percent",
		maximumFractionDigits: 0
	}).format(percent / 100);
}

export function formatRating(
	rating: number,
	language: RewindLanguage = DEFAULT_REWIND_LANGUAGE
): string {
	return formatRewindNumber(rating, language, { min: 1, max: 1 });
}

export function rewindImageFileName(username: string, year: number): string {
	return `completr-rewind-${username}-${year}.png`;
}

export function rewindGamesImageFileName(
	username: string,
	year: number
): string {
	return `completr-rewind-${username}-${year}-games.png`;
}
