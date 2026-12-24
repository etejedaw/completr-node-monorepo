import {
	type RewindInsightKind,
	type RewindLengthRange,
	type RewindPremiumAccessKind
} from "../../core/models/rewind.model";

export type RewindPremiumLabels = Record<RewindPremiumAccessKind, string>;

export interface RewindSummaryCopy {
	played: string;
	finished: string;
	abandoned: string;
	started: string;
	game: (count: number) => string;
	participle: (verb: string, count: number) => string;
	and: string;
	empty: string;
}

export interface RewindTallyCopy {
	played: string;
	finished: string;
	abandoned: string;
	hoursPlayed: string;
	platinums: string;
	finishRate: string;
	averageRating: string;
	outOf: (value: string, scale: number) => string;
}

export interface RewindHighlightsCopy {
	topRated: string;
	ratedOutOf: (rating: number) => string;
	bestValue: string;
	bestValueHint: string;
	firstOfYear: string;
	lastOfYear: string;
	longest: string;
	fastest: string;
	hoursSuffix: (isEstimate: boolean) => string;
	longestStreak: string;
	monthsInARow: string;
	busiestMonth: string;
	gamesFinished: (count: number) => string;
	topGenres: string;
	topTags: string;
	platforms: string;
	classic: string;
	releasedIn: (year: number) => string;
	games: (count: number) => string;
	runs: (count: number) => string;
}

export interface RewindPlatinumsCopy {
	inTheYear: string;
	dateRange: (from: string, to: string) => string;
	gameLabel: (title: string, date: string) => string;
}

export interface RewindTimelineCopy {
	abandonedGames: (count: number) => string;
	abandonedGameLabel: (title: string, date: string) => string;
	abandonedBadge: string;
	platinumGameLabel: (title: string, date: string) => string;
	platinumBadge: string;
}

export interface RewindAiRecapCopy {
	heading: string;
	premiumLabels: RewindPremiumLabels;
	insights: string;
	insightKinds: Record<RewindInsightKind, string>;
	funFact: string;
	nextYearChallenge: (year: number) => string;
}

export interface RewindPremiumStatsCopy {
	heading: string;
	premiumLabels: RewindPremiumLabels;
	hoursByMonth: string;
	hoursByMonthHint: string;
	hours: string;
	month: string;
	tasteVsCritics: string;
	tasteVsCriticsHint: string;
	game: string;
	yourRating: string;
	critics: string;
	gap: string;
	likedMore: string;
	likedLess: string;
	agreed: string;
	backlogFlow: string;
	backlogFlowHint: string;
	added: string;
	finished: string;
	netBalance: string;
	backlogGrew: (count: number) => string;
	backlogShrank: (count: number) => string;
	backlogEven: string;
	genreShare: string;
	genreShareHint: string;
	moreGenres: (count: number) => string;
	genre: string;
	games: string;
	share: string;
}

export interface RewindYearMixCopy {
	heading: string;
	gameLength: string;
	gameLengthHint: string;
	lengthRanges: Record<RewindLengthRange, string>;
	length: string;
	withoutHours: (count: string) => string;
	releaseDecades: string;
	releaseDecadesHint: string;
	decade: string;
	decadeLabel: (decade: number) => string;
	topDecade: (label: string) => string;
	withoutRelease: (count: string) => string;
	games: string;
	share: string;
}

export interface RewindPageCopy {
	ownerEyebrow: string;
	visitorEyebrow: (username: string) => string;
	share: string;
	year: string;
	yearHeading: string;
	results: string;
	highlights: string;
	gameOfTheYear: string;
	visitorGameOfTheYear: (username: string) => string;
	shareHeadline: (year: number) => string;
	visitorShareHeadline: (username: string, year: number) => string;
	shareDescription: string;
	finishedIn: (year: number) => string;
	closedIn: (year: number) => string;
	moreRewinds: string;
	seeAll: string;
	loading: string;
	privateTitle: string;
	notAvailableTitle: string;
	notAvailableMessage: string;
	seeAllRewinds: string;
	notGeneratedTitle: string;
	notGeneratedMessage: string;
	backToProfile: string;
	generateRewind: string;
	failedTitle: string;
	failedMessage: string;
	tryAgain: string;
}

export interface RewindCopy {
	locale: string;
	dayMonthStyle: "long" | "short";
	page: RewindPageCopy;
	summary: RewindSummaryCopy;
	tally: RewindTallyCopy;
	highlights: RewindHighlightsCopy;
	timeline: RewindTimelineCopy;
	platinums: RewindPlatinumsCopy;
	aiRecap: RewindAiRecapCopy;
	premiumStats: RewindPremiumStatsCopy;
	yearMix: RewindYearMixCopy;
}
