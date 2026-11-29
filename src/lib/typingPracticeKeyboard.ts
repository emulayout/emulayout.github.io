import type { DisplayCell } from '$lib/layoutDisplay';
import type { LayoutInputProfile, LayoutInputResult } from '$lib/layoutInputBehaviors';
import { resolveLayoutInput } from '$lib/layoutInputBehaviors';
import { hasTypingPracticeInputError, type TypingPracticeSession } from '$lib/typingPractice';
import { isHomeKeySlot, shiftedKeyCharacter } from '$lib/cmini/keyboard';
import {
	DEFAULT_TYPING_PRACTICE_LEVEL_MAP,
	getTypingPracticeSlotLevel,
	typingPracticePositionKey,
	type TypingPracticeLevel,
	type TypingPracticeLevelMap
} from '$lib/typingPracticeLevels';

export type { TypingPracticeLevel };

export function isTypingPracticeHomeKeySlot(row: number, column: number): boolean {
	return isHomeKeySlot(row, column);
}

export function isTypingPracticeHomeKey({ slot, displayColumn }: DisplayCell): boolean {
	if (!slot) return false;
	const [row, column] = slot.split(',').map(Number);
	return isTypingPracticeHomeKeySlot(row, displayColumn ?? column);
}

export function isTypingPracticeLevelKey(
	{ slot, displayColumn }: DisplayCell,
	level: TypingPracticeLevel,
	levelMap: TypingPracticeLevelMap = DEFAULT_TYPING_PRACTICE_LEVEL_MAP
): boolean {
	if (!slot) return false;
	if (level === '5') return true;
	const positionKey = typingPracticePositionKey(slot, displayColumn);
	if (!positionKey) return false;
	return Number(getTypingPracticeSlotLevel(levelMap, positionKey)) <= Number(level);
}

export function resolveSimulatedTypingPracticeThumbInput(
	session: TypingPracticeSession,
	thumbKeys: readonly string[],
	inputProfile: LayoutInputProfile | undefined,
	inputHistory: string,
	disabledMappingIds: readonly string[] = []
): LayoutInputResult | undefined {
	const activeWord = session.remainingWords[0];
	if (!activeWord || hasTypingPracticeInputError(session)) return undefined;

	const inputLength = Array.from(session.input).length;
	const remainingTarget = Array.from(activeWord.text).slice(inputLength).join('');
	if (!remainingTarget) return undefined;

	const disabledMappings = new Set(disabledMappingIds);
	for (const thumbKey of thumbKeys) {
		const inputValues = Array.from(
			new Set(
				[thumbKey, shiftedKeyCharacter(thumbKey)].filter(
					(inputValue): inputValue is string => inputValue !== undefined
				)
			)
		);
		for (const inputValue of inputValues) {
			const result = resolveLayoutInput(inputProfile, inputHistory, inputValue, disabledMappings);
			if (result.text.length > 0 && remainingTarget.startsWith(result.text)) return result;
		}
	}
	return undefined;
}

export function resolveNextTypingPracticeKeys(
	session: TypingPracticeSession,
	availableKeys: readonly string[],
	inputProfile: LayoutInputProfile | undefined,
	inputHistory: string,
	disabledMappingIds: readonly string[] = []
): string[] {
	const activeWord = session.remainingWords[0];
	if (!activeWord || hasTypingPracticeInputError(session)) return [];

	const inputLength = Array.from(session.input).length;
	const remainingTarget = Array.from(activeWord.text).slice(inputLength).join('');
	if (!remainingTarget) return [];

	const disabledMappings = new Set(disabledMappingIds);
	const nextCharacter = Array.from(remainingTarget)[0];
	const inputValuesByKey = new Map(
		availableKeys.map((key) => [
			key,
			Array.from(
				new Set(
					[key, shiftedKeyCharacter(key)].filter(
						(inputValue): inputValue is string => inputValue !== undefined
					)
				)
			)
		])
	);
	const directKey = availableKeys.find((key) => inputValuesByKey.get(key)?.includes(nextCharacter));
	const candidates = directKey
		? [directKey, ...availableKeys.filter((key) => key !== directKey)]
		: availableKeys;

	return candidates.filter((key) => {
		return inputValuesByKey.get(key)?.some((inputValue) => {
			const result = resolveLayoutInput(inputProfile, inputHistory, inputValue, disabledMappings);
			return result.text.length > 0 && remainingTarget.startsWith(result.text);
		});
	});
}
