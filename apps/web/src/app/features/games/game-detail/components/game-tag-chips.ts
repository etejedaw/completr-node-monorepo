import { type CommunityTag } from "../../../../core/services/mood-tags.model";
import { type CodedTag } from "../../../../shared/utils/tag-code.model";
import { type GameTagChip } from "./game-tags.model";

export function mineFirst(tags: readonly CommunityTag[]) {
	return [...tags.filter(tag => tag.mine), ...tags.filter(tag => !tag.mine)];
}

export function foldGameTagChips(
	chips: readonly GameTagChip[],
	shown: number,
	touchedCodes: ReadonlySet<string>
) {
	return chips.filter(
		(chip, index) =>
			index < shown || chip.mine || touchedCodes.has(chip.code)
	);
}

export function buildGameTagChips(
	community: readonly CommunityTag[],
	mine: readonly CodedTag[],
	touchedCodes: ReadonlySet<string>
): GameTagChip[] {
	const myVersionByCode = new Map<string, string>();
	for (const { tag, code } of mine)
		if (!myVersionByCode.has(code)) myVersionByCode.set(code, tag);

	const knownCodes = new Set(community.map(item => item.code));
	const chips = community.map(item => {
		const myVersion = myVersionByCode.get(item.code);
		const isMine = myVersion !== undefined;
		const othersPlayers = item.players - (item.mine ? 1 : 0);
		return {
			tag: myVersion ?? item.tag,
			code: item.code,
			mine: isMine,
			players: Math.max(0, othersPlayers + (isMine ? 1 : 0))
		};
	});
	const added = [...myVersionByCode]
		.filter(([code]) => !knownCodes.has(code))
		.map(([code, tag]) => ({ tag, code, mine: true, players: 1 }));
	return [...chips, ...added].filter(
		chip => chip.players > 0 || touchedCodes.has(chip.code)
	);
}
