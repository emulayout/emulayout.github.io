import { describe, expect, test } from 'bun:test';
import { isTypingPracticeLevelKey } from '$lib/typingPracticeKeyboard';
import {
	DEFAULT_TYPING_PRACTICE_LEVEL_MAP,
	clearTypingPracticeEditableLevel,
	createDefaultTypingPracticeLevelMap,
	getTypingPracticeSlotLevel,
	isDefaultTypingPracticeLevelMap,
	parseTypingPracticeLevelMap,
	serializeTypingPracticeLevelMap,
	toggleTypingPracticeSlotLevel
} from '$lib/typingPracticeLevels';

describe('typing practice custom levels', () => {
	test('uses default physical level regions and Level 5 fallback', () => {
		const defaults = createDefaultTypingPracticeLevelMap();
		expect(defaults).toEqual(DEFAULT_TYPING_PRACTICE_LEVEL_MAP);
		expect(isDefaultTypingPracticeLevelMap(defaults)).toBe(true);
		expect(getTypingPracticeSlotLevel(defaults, '1,0')).toBe('1');
		expect(getTypingPracticeSlotLevel(defaults, '2,1')).toBe('2');
		expect(getTypingPracticeSlotLevel(defaults, '0,1')).toBe('3');
		expect(getTypingPracticeSlotLevel(defaults, '0,3')).toBe('4');
		expect(getTypingPracticeSlotLevel(defaults, '2,0')).toBe('4');
		expect(getTypingPracticeSlotLevel(defaults, '2,9')).toBe('4');
		expect(getTypingPracticeSlotLevel(defaults, '0,0')).toBe('5');
		expect(getTypingPracticeSlotLevel(defaults, '0,4')).toBe('5');
		expect(getTypingPracticeSlotLevel(defaults, '2,8')).toBe('5');
		expect(getTypingPracticeSlotLevel(defaults, '3,0')).toBe('5');
	});

	test('toggles, reassigns, and clears level keys without mutating input', () => {
		const defaults = createDefaultTypingPracticeLevelMap();

		const added = toggleTypingPracticeSlotLevel(defaults, '0,0', '1');
		expect(getTypingPracticeSlotLevel(added, '0,0')).toBe('1');
		expect(getTypingPracticeSlotLevel(defaults, '0,0')).toBe('5');
		expect(isDefaultTypingPracticeLevelMap(added)).toBe(false);

		const reassigned = toggleTypingPracticeSlotLevel(added, '0,1', '1');
		expect(getTypingPracticeSlotLevel(reassigned, '0,1')).toBe('1');

		const removedToLevel5 = toggleTypingPracticeSlotLevel(reassigned, '0,0', '1');
		expect(getTypingPracticeSlotLevel(removedToLevel5, '0,0')).toBe('5');

		const cleared = clearTypingPracticeEditableLevel(reassigned, '1');
		expect(getTypingPracticeSlotLevel(cleared, '1,0')).toBe('5');
		expect(getTypingPracticeSlotLevel(cleared, '0,2')).toBe('3');
	});

	test('evaluates cumulative key availability against custom level maps', () => {
		let custom = clearTypingPracticeEditableLevel(createDefaultTypingPracticeLevelMap(), '1');
		custom = toggleTypingPracticeSlotLevel(custom, '0,0', '1');
		custom = toggleTypingPracticeSlotLevel(custom, '3,0', '2');
		custom = toggleTypingPracticeSlotLevel(custom, '1,-1', '3');

		expect(isTypingPracticeLevelKey({ char: 'q', slot: '0,0' }, '1', custom)).toBe(true);
		expect(isTypingPracticeLevelKey({ char: 'a', slot: '1,0' }, '1', custom)).toBe(false);
		expect(isTypingPracticeLevelKey({ char: 't', slot: '3,0' }, '1', custom)).toBe(false);
		expect(isTypingPracticeLevelKey({ char: 't', slot: '3,0' }, '2', custom)).toBe(true);
		expect(
			isTypingPracticeLevelKey({ char: '\\', slot: '1,10', displayColumn: -1 }, '2', custom)
		).toBe(false);
		expect(
			isTypingPracticeLevelKey({ char: '\\', slot: '1,10', displayColumn: -1 }, '3', custom)
		).toBe(true);
		expect(isTypingPracticeLevelKey({ char: 'a', slot: '1,0' }, '5', custom)).toBe(true);
	});

	test('round-trips serialized level maps and rejects invalid or unsafe entries', () => {
		const defaults = createDefaultTypingPracticeLevelMap();
		const custom = toggleTypingPracticeSlotLevel(defaults, '0,0', '1');
		expect(parseTypingPracticeLevelMap(serializeTypingPracticeLevelMap(custom))).toEqual(custom);

		expect(parseTypingPracticeLevelMap(null)).toEqual(defaults);
		expect(parseTypingPracticeLevelMap('{')).toEqual(defaults);
		expect(parseTypingPracticeLevelMap('{"version":2,"levels":{}}')).toEqual(defaults);

		const sanitized = parseTypingPracticeLevelMap(
			'{"version":1,"levels":{"0,0":"1","1,0":"5","bad":"2","__proto__":"1","constructor":"2"}}'
		);
		expect(sanitized).toEqual({ '0,0': '1' });
		expect(Object.hasOwn(sanitized, '__proto__')).toBe(false);
		expect(Object.hasOwn(sanitized, 'constructor')).toBe(false);
	});
});
