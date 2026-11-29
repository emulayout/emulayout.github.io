export const TYPING_PRACTICE_LEVELS_STORAGE_KEY = 'typingPracticeLevels';

const TYPING_PRACTICE_LEVELS_VERSION = 1;
const POSITION_KEY_PATTERN = /^-?\d+,-?\d+$/;

export type TypingPracticeLevel = '1' | '2' | '3' | '4' | '5';
export type TypingPracticeEditableLevel = '1' | '2' | '3' | '4';
export type TypingPracticeLevelMap = Readonly<Record<string, TypingPracticeEditableLevel>>;

export const TYPING_PRACTICE_EDITABLE_LEVELS: readonly TypingPracticeEditableLevel[] = [
	'1',
	'2',
	'3',
	'4'
];

export const DEFAULT_TYPING_PRACTICE_LEVEL_MAP: TypingPracticeLevelMap = {
	'0,1': '3',
	'0,2': '3',
	'0,3': '4',
	'0,6': '4',
	'0,7': '3',
	'0,8': '3',
	'1,0': '1',
	'1,1': '1',
	'1,2': '1',
	'1,3': '1',
	'1,4': '4',
	'1,5': '4',
	'1,6': '1',
	'1,7': '1',
	'1,8': '1',
	'1,9': '1',
	'2,0': '4',
	'2,1': '2',
	'2,2': '2',
	'2,3': '4',
	'2,5': '4',
	'2,6': '2',
	'2,7': '2',
	'2,9': '4'
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isEditableLevel(value: unknown): value is TypingPracticeEditableLevel {
	return value === '1' || value === '2' || value === '3' || value === '4';
}

export function typingPracticePositionKey(
	slot: string | null | undefined,
	displayColumn?: number
): string | null {
	if (!slot) return null;
	const parts = slot.split(',');
	if (parts.length !== 2) return null;
	const row = Number(parts[0]);
	const column = Number(parts[1]);
	if (!Number.isInteger(row) || !Number.isInteger(column)) return null;
	const resolvedColumn = displayColumn ?? column;
	if (!Number.isInteger(resolvedColumn)) return null;
	return `${row},${resolvedColumn}`;
}

export function normalizeTypingPracticeLevelMap(
	value: unknown
): Record<string, TypingPracticeEditableLevel> {
	const normalized: Record<string, TypingPracticeEditableLevel> = {};
	if (!isRecord(value)) return normalized;

	for (const key of Object.keys(value).sort()) {
		if (!POSITION_KEY_PATTERN.test(key)) continue;
		const level = value[key];
		if (isEditableLevel(level)) {
			normalized[key] = level;
		}
	}
	return normalized;
}

export function createDefaultTypingPracticeLevelMap(): Record<string, TypingPracticeEditableLevel> {
	return { ...DEFAULT_TYPING_PRACTICE_LEVEL_MAP };
}

export function cloneTypingPracticeLevelMap(
	levelMap: TypingPracticeLevelMap
): Record<string, TypingPracticeEditableLevel> {
	return normalizeTypingPracticeLevelMap(levelMap);
}

export function getTypingPracticeSlotLevel(
	levelMap: TypingPracticeLevelMap,
	positionKey: string
): TypingPracticeLevel {
	return Object.hasOwn(levelMap, positionKey) && isEditableLevel(levelMap[positionKey])
		? levelMap[positionKey]
		: '5';
}

export function toggleTypingPracticeSlotLevel(
	levelMap: TypingPracticeLevelMap,
	positionKey: string,
	targetLevel: TypingPracticeEditableLevel
): Record<string, TypingPracticeEditableLevel> {
	const next = cloneTypingPracticeLevelMap(levelMap);
	if (!POSITION_KEY_PATTERN.test(positionKey)) return next;
	if (getTypingPracticeSlotLevel(next, positionKey) === targetLevel) {
		delete next[positionKey];
	} else {
		next[positionKey] = targetLevel;
	}
	return next;
}

export function clearTypingPracticeEditableLevel(
	levelMap: TypingPracticeLevelMap,
	targetLevel: TypingPracticeEditableLevel
): Record<string, TypingPracticeEditableLevel> {
	const next = cloneTypingPracticeLevelMap(levelMap);
	for (const key of Object.keys(next)) {
		if (next[key] === targetLevel) {
			delete next[key];
		}
	}
	return next;
}

export function isDefaultTypingPracticeLevelMap(levelMap: TypingPracticeLevelMap): boolean {
	const normalized = normalizeTypingPracticeLevelMap(levelMap);
	const defaultKeys = Object.keys(DEFAULT_TYPING_PRACTICE_LEVEL_MAP);
	const normalizedKeys = Object.keys(normalized);
	if (normalizedKeys.length !== defaultKeys.length) return false;
	return defaultKeys.every((key) => normalized[key] === DEFAULT_TYPING_PRACTICE_LEVEL_MAP[key]);
}

export function parseTypingPracticeLevelMap(
	storedValue: string | null
): Record<string, TypingPracticeEditableLevel> {
	if (storedValue === null) return createDefaultTypingPracticeLevelMap();
	try {
		const document: unknown = JSON.parse(storedValue);
		if (
			!isRecord(document) ||
			document.version !== TYPING_PRACTICE_LEVELS_VERSION ||
			!isRecord(document.levels)
		) {
			return createDefaultTypingPracticeLevelMap();
		}
		return normalizeTypingPracticeLevelMap(document.levels);
	} catch {
		return createDefaultTypingPracticeLevelMap();
	}
}

export function serializeTypingPracticeLevelMap(levelMap: TypingPracticeLevelMap): string {
	return JSON.stringify({
		version: TYPING_PRACTICE_LEVELS_VERSION,
		levels: normalizeTypingPracticeLevelMap(levelMap)
	});
}
