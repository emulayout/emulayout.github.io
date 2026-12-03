import { describe, expect, test } from 'bun:test';
import { createDefaultKeyboardInputConfig } from '$lib/keyboardInputConfig';
import { topologyPreviewRows } from '$lib/keyboardTopology';
import { decodeLayout } from '$lib/layoutCodec';
import {
	computeDisplayRows,
	displayRowsToString,
	fillPreviewKeyboardRows,
	getAnglemodBottomRowSlots,
	logicalSlotForAnglemodDisplaySlot
} from '$lib/layoutDisplay';
import {
	collectReachableTargetCharacters,
	unreachableTargetLayoutKeys
} from '$lib/layoutKeyReachability';
import { createLayoutTestKeyMaps, withKeyboardInputConfig } from '$lib/layoutTestEmulator';
import {
	applyPracticeKeySwaps,
	collectPreviewSlotChars,
	describePracticeKeyModifications,
	parsePracticeKeyOriginsParam,
	PRACTICE_KEY_MODS_DISABLED_PARAM,
	PRACTICE_KEY_MODS_PARAM,
	readPracticeKeyModificationsFromSearchParams,
	revertPracticeKeyModification,
	serializePracticeKeyOriginsParam,
	swapPracticeKeySlots,
	writePracticeKeyModificationsParams
} from '$lib/typingPracticeKeySwaps';
import { easyHarlot } from './fixtures/topologyLayouts';

const qwerty = decodeLayout([
	'QWERTY',
	'1',
	'2025-01-01',
	0,
	[
		'q',
		'w',
		'e',
		'r',
		't',
		'y',
		'u',
		'i',
		'o',
		'p',
		'a',
		's',
		'd',
		'f',
		'g',
		'h',
		'j',
		'k',
		'l',
		';',
		'z',
		'x',
		'c',
		'v',
		'b',
		'n',
		'm',
		',',
		'.',
		'/'
	],
	[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
	[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
]);

const qwertyRows = computeDisplayRows(qwerty);
const qwertyBasePreview = fillPreviewKeyboardRows(qwertyRows);
const qwertyBaseChars = collectPreviewSlotChars(qwertyBasePreview);
const qwertyKeyMaps = createLayoutTestKeyMaps(displayRowsToString(qwertyRows), {
	layout: qwerty,
	rows: qwertyRows
});

describe('typingPracticeKeySwaps', () => {
	test('swaps two keys, describes a swap, and cancels out when swapped back or reverted', () => {
		const origins = swapPracticeKeySlots({}, '1,0', '0,2', qwertyBaseChars);
		expect(origins).toEqual({ '1,0': '0,2', '0,2': '1,0' });
		const described = describePracticeKeyModifications(origins, qwertyBasePreview);
		expect(described).toEqual([
			{
				id: 'swap:0,2:1,0',
				kind: 'swap',
				keys: ['e', 'a'],
				slots: ['0,2', '1,0'],
				ariaLabel: 'e swapped with a'
			}
		]);

		const reverted = revertPracticeKeyModification(origins, described[0], qwertyBaseChars);
		expect(reverted).toEqual({});
		expect(describePracticeKeyModifications(reverted, qwertyBasePreview)).toEqual([]);

		const swappedBack = swapPracticeKeySlots(origins, '1,0', '0,2', qwertyBaseChars);
		expect(swappedBack).toEqual({});
	});

	test('summarizes a 3-key cycle as plain move phrases and reverts one step cleanly', () => {
		// Swap a (1,0) and e (0,2), then swap the key now at e (a at 0,2) with i (0,7).
		const afterFirst = swapPracticeKeySlots({}, '1,0', '0,2', qwertyBaseChars);
		const afterSecond = swapPracticeKeySlots(afterFirst, '0,2', '0,7', qwertyBaseChars);
		const described = describePracticeKeyModifications(afterSecond, qwertyBasePreview);
		expect(described).toEqual([
			{
				id: 'move:0,2->1,0',
				kind: 'move',
				key: 'e',
				targetKey: 'a',
				slots: ['0,2', '1,0'],
				ariaLabel: "e moved to a's spot"
			},
			{
				id: 'move:1,0->0,7',
				kind: 'move',
				key: 'a',
				targetKey: 'i',
				slots: ['1,0', '0,7'],
				ariaLabel: "a moved to i's spot"
			},
			{
				id: 'move:0,7->0,2',
				kind: 'move',
				key: 'i',
				targetKey: 'e',
				slots: ['0,7', '0,2'],
				ariaLabel: "i moved to e's spot"
			}
		]);

		// Reverting "a moved to i's spot" returns a to 1,0 and leaves e <-> i.
		const afterPartialRevert = revertPracticeKeyModification(
			afterSecond,
			described[1],
			qwertyBaseChars
		);
		expect(describePracticeKeyModifications(afterPartialRevert, qwertyBasePreview)).toEqual([
			{
				id: 'swap:0,2:0,7',
				kind: 'swap',
				keys: ['e', 'i'],
				slots: ['0,2', '0,7'],
				ariaLabel: 'e swapped with i'
			}
		]);
	});

	test('collapses empty-slot hops and handles duplicate characters', () => {
		const sparse = decodeLayout([
			'sparse-dup',
			'1',
			'2026-01-01',
			0,
			['y', 'l', 'd', 'w', 'y'],
			[0, 0, 0, 0, 0],
			[0, 1, 2, 3, 9]
		]);
		const sparseRows = computeDisplayRows(sparse);
		const sparsePreview = fillPreviewKeyboardRows(sparseRows);
		const sparseChars = collectPreviewSlotChars(sparsePreview);

		// Swapping two identical 'y' keys (0,0 and 0,9) produces no modification.
		expect(swapPracticeKeySlots({}, '0,0', '0,9', sparseChars)).toEqual({});

		// Moving 'l' (0,1) to empty slot 0,4, then moving 'l' from 0,4 to empty slot 0,5
		// collapses to a single direct move from 0,1 to 0,5.
		const move1 = swapPracticeKeySlots({}, '0,1', '0,4', sparseChars);
		const move2 = swapPracticeKeySlots(move1, '0,4', '0,5', sparseChars);
		expect(move2).toEqual({ '0,1': '0,5', '0,5': '0,1' });
		const described = describePracticeKeyModifications(move2, sparsePreview);
		expect(described).toEqual([
			{
				id: 'move:0,1->0,5',
				kind: 'move',
				key: 'l',
				targetSlotLabel: 'Row 1, key 6',
				slots: ['0,1', '0,5'],
				ariaLabel: 'l moved to Row 1, key 6'
			}
		]);

		expect(revertPracticeKeyModification(move2, described[0], sparseChars)).toEqual({});

		// Moving it back to 0,1 clears everything.
		expect(swapPracticeKeySlots(move2, '0,5', '0,1', sparseChars)).toEqual({});
	});

	test('applyPracticeKeySwaps updates keyMaps while preserving fingerBySlot and base metadata', () => {
		const origins = swapPracticeKeySlots({}, '1,0', '0,2', qwertyBaseChars);
		const applied = applyPracticeKeySwaps({
			layout: qwerty,
			basePreviewRows: qwertyBasePreview,
			keyMaps: qwertyKeyMaps,
			origins,
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve'
		});

		expect(applied.hasInvalidOrigins).toBe(false);
		expect(applied.modifiedSlots).toEqual(new Set(['1,0', '0,2']));
		expect(applied.layout.positionBySlot.get('1,0')).toBe('e');
		expect(applied.layout.positionBySlot.get('0,2')).toBe('a');
		expect(applied.layout.fingerBySlot).toBe(qwerty.fingerBySlot);

		const configured = withKeyboardInputConfig(
			applied.keyMaps,
			applied.layout,
			createDefaultKeyboardInputConfig()
		);
		// Physical 'e' key now emits 'a', physical 'a' key now emits 'e'.
		expect(configured.inputKeyMap?.e).toBe('a');
		expect(configured.inputKeyMap?.a).toBe('e');
	});

	test('moving an ISO mismatch key onto an empty ANSI slot makes it reachable on ANSI', () => {
		const iso = decodeLayout(easyHarlot('iso'));
		const isoRows = computeDisplayRows(iso);
		const isoPreview = topologyPreviewRows(iso, isoRows, 'ansi', 'preserve')!;
		const isoKeyMaps = createLayoutTestKeyMaps(displayRowsToString(isoRows), {
			layout: iso,
			rows: isoRows
		});
		const isoChars = collectPreviewSlotChars(isoPreview);

		// Find the unavailable ISO slot ('q' at 2,0) and an empty ANSI slot on row 2 (2,104).
		const isoExtraCell = isoPreview.flat().find((cell) => Boolean(cell.unavailableReason));
		const emptyAnsiCell = isoPreview
			.flat()
			.find((cell) => cell.slot?.startsWith('2,') && cell.char === '');
		expect(isoExtraCell?.slot).toBeDefined();
		expect(emptyAnsiCell?.slot).toBeDefined();

		const origins = swapPracticeKeySlots({}, isoExtraCell!.slot!, emptyAnsiCell!.slot!, isoChars);
		const applied = applyPracticeKeySwaps({
			layout: iso,
			basePreviewRows: isoPreview,
			keyMaps: isoKeyMaps,
			origins,
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve'
		});

		const config = createDefaultKeyboardInputConfig();
		const reachable = collectReachableTargetCharacters(applied.keyMaps, applied.layout, config);
		const unreachable = unreachableTargetLayoutKeys(applied.layout, reachable);
		expect(unreachable.has(isoExtraCell!.char)).toBe(false);

		const configured = withKeyboardInputConfig(applied.keyMaps, applied.layout, config);
		// The first empty ANSI slot on row 2 of easyHarlot('iso') is column 7 (QWERTY ',').
		expect(configured.inputKeyMap?.[',']).toBe(isoExtraCell!.char);
	});

	test('rebuilds thumbKeysByHand when swapping a thumb key with a main-row key', () => {
		const thumbLayout = decodeLayout([
			'thumb-test',
			'1',
			'2026-01-01',
			0,
			['q', 'w', 'e', 'r', 't', 'a', 's', 'd', 'f', 'g', 'n'],
			[0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 3],
			[0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 3]
		]);
		const thumbRows = computeDisplayRows(thumbLayout);
		const thumbPreview = fillPreviewKeyboardRows(thumbRows);
		const thumbChars = collectPreviewSlotChars(thumbPreview);
		const thumbKeyMaps = createLayoutTestKeyMaps(displayRowsToString(thumbRows), {
			layout: thumbLayout,
			rows: thumbRows
		});

		const origins = swapPracticeKeySlots({}, '3,3', '1,0', thumbChars);
		const applied = applyPracticeKeySwaps({
			layout: thumbLayout,
			basePreviewRows: thumbPreview,
			keyMaps: thumbKeyMaps,
			origins,
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve'
		});

		expect(applied.layout.thumbKeysByHand.l).toEqual([{ key: 'a', col: 3 }]);
		expect(applied.layout.positionBySlot.get('1,0')).toBe('n');
		expect(applied.layout.positionBySlot.get('3,3')).toBe('a');
	});

	test('marks stale origins invalid and falls back safely', () => {
		const applied = applyPracticeKeySwaps({
			layout: qwerty,
			basePreviewRows: qwertyBasePreview,
			keyMaps: qwertyKeyMaps,
			origins: { '2,10': '1,0', '1,0': '2,10' },
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve'
		});
		expect(applied.hasInvalidOrigins).toBe(true);
		expect(applied.modifications).toEqual([]);
		expect(applied.previewRows).toBe(qwertyBasePreview);
	});

	test('serializes and parses URL mods params canonically across swaps, cycles, and multiple changes', () => {
		expect(serializePracticeKeyOriginsParam({})).toBe('');

		// Single swap (a <-> e): lowest slot 0,2 comes first.
		const singleSwap = swapPracticeKeySlots({}, '1,0', '0,2', qwertyBaseChars);
		expect(serializePracticeKeyOriginsParam(singleSwap)).toBe('0.2-1.0');
		expect(parsePracticeKeyOriginsParam('1.0-0.2')).toEqual(singleSwap);

		// 3-cycle: e -> a -> i -> e.
		const cycle = swapPracticeKeySlots(singleSwap, '0,2', '0,7', qwertyBaseChars);
		expect(serializePracticeKeyOriginsParam(cycle)).toBe('0.2-1.0-0.7');
		expect(parsePracticeKeyOriginsParam('0.2-1.0-0.7')).toEqual(cycle);

		// Multiple disjoint cycles + empty ISO placeholder slot > 100.
		const twoSwaps = swapPracticeKeySlots(
			singleSwap,
			'2,0',
			'2,104',
			new Map([...qwertyBaseChars, ['2,104', '']])
		);
		const encodedTwo = serializePracticeKeyOriginsParam(twoSwaps);
		expect(encodedTwo).toBe('0.2-1.0_2.0-2.104');
		expect(parsePracticeKeyOriginsParam(encodedTwo)).toEqual(twoSwaps);

		// Rejects malformed or duplicate slot references.
		expect(parsePracticeKeyOriginsParam('')).toEqual({});
		expect(parsePracticeKeyOriginsParam('1.0')).toEqual({});
		expect(parsePracticeKeyOriginsParam('1.0-bad')).toEqual({});
		expect(parsePracticeKeyOriginsParam('0.2-1.0_1.0-2.4')).toEqual({});
		expect(parsePracticeKeyOriginsParam('0.2-0.2')).toEqual({});
	});

	test('reads and writes search params including disabled flag only when mods are present', () => {
		const singleSwap = swapPracticeKeySlots({}, '1,0', '2,4', qwertyBaseChars);
		const params = new URLSearchParams();
		writePracticeKeyModificationsParams(params, { origins: singleSwap, disabled: false });
		expect(params.get(PRACTICE_KEY_MODS_PARAM)).toBe('1.0-2.4');
		expect(params.has(PRACTICE_KEY_MODS_DISABLED_PARAM)).toBe(false);
		expect(readPracticeKeyModificationsFromSearchParams(params)).toEqual({
			origins: singleSwap,
			disabled: false
		});

		const disabledParams = new URLSearchParams();
		writePracticeKeyModificationsParams(disabledParams, { origins: singleSwap, disabled: true });
		expect(disabledParams.get(PRACTICE_KEY_MODS_PARAM)).toBe('1.0-2.4');
		expect(disabledParams.get(PRACTICE_KEY_MODS_DISABLED_PARAM)).toBe('1');
		expect(readPracticeKeyModificationsFromSearchParams(disabledParams)).toEqual({
			origins: singleSwap,
			disabled: true
		});

		// Orphaned modsOff without valid mods is ignored when reading and omitted when writing.
		const orphan = new URLSearchParams([[PRACTICE_KEY_MODS_DISABLED_PARAM, '1']]);
		expect(readPracticeKeyModificationsFromSearchParams(orphan)).toEqual({
			origins: {},
			disabled: false
		});
		const emptyOut = new URLSearchParams();
		writePracticeKeyModificationsParams(emptyOut, { origins: {}, disabled: true });
		expect(emptyOut.toString()).toBe('');
	});

	test('applies Anglemod rotation after base practice swaps and keeps Modifications invariant', () => {
		const anglemodSlots = getAnglemodBottomRowSlots(qwertyBasePreview);
		expect(anglemodSlots).toEqual(['2,0', '2,1', '2,2', '2,3', '2,4']);

		// Swap z (2,0) and x (2,1) first, then activate Anglemod.
		// Base bottom-left: z x c v b -> swapped: x z c v b -> Anglemod rotated: z c v b x.
		const swappedBottom = swapPracticeKeySlots({}, '2,0', '2,1', qwertyBaseChars);
		const withAnglemod = applyPracticeKeySwaps({
			layout: qwerty,
			basePreviewRows: qwertyBasePreview,
			keyMaps: qwertyKeyMaps,
			origins: swappedBottom,
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve',
			anglemodSlots
		});

		expect(withAnglemod.previewRows[2].slice(0, 5).map((cell) => cell.char)).toEqual([
			'z',
			'c',
			'v',
			'b',
			'x'
		]);
		expect(withAnglemod.modifications).toEqual([
			{
				id: 'swap:2,0:2,1',
				kind: 'swap',
				keys: ['z', 'x'],
				slots: ['2,0', '2,1'],
				ariaLabel: 'z swapped with x'
			}
		]);
		// Modified badges travel with the rotated physical slots: x (2,1 -> 2,0) and z (2,0 -> 2,4).
		expect(withAnglemod.modifiedSlots).toEqual(new Set(['2,0', '2,4']));

		// Now with Anglemod active, drag displayed 2,0 ('x') onto 1,0 ('a'):
		// display 2,0 maps to logical slot 2,1 ('x'), recording a <-> x cleanly.
		const fromLogical = logicalSlotForAnglemodDisplaySlot('2,0', anglemodSlots);
		const toLogical = logicalSlotForAnglemodDisplaySlot('1,0', anglemodSlots);
		const swappedWhileAnglemod = swapPracticeKeySlots({}, fromLogical, toLogical, qwertyBaseChars);
		expect(swappedWhileAnglemod).toEqual({ '1,0': '2,1', '2,1': '1,0' });

		const appliedWhileAnglemod = applyPracticeKeySwaps({
			layout: qwerty,
			basePreviewRows: qwertyBasePreview,
			keyMaps: qwertyKeyMaps,
			origins: swappedWhileAnglemod,
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve',
			anglemodSlots
		});
		expect(appliedWhileAnglemod.previewRows[1][0].char).toBe('x');
		expect(appliedWhileAnglemod.previewRows[2].slice(0, 5).map((cell) => cell.char)).toEqual([
			'a',
			'c',
			'v',
			'b',
			'z'
		]);
		expect(appliedWhileAnglemod.modifiedSlots).toEqual(new Set(['1,0', '2,0']));
		expect(appliedWhileAnglemod.modifications[0]?.ariaLabel).toBe('a swapped with x');

		// Turning Anglemod off rotates the row back while keeping a <-> x invariant.
		const unanglemodded = applyPracticeKeySwaps({
			layout: qwerty,
			basePreviewRows: qwertyBasePreview,
			keyMaps: qwertyKeyMaps,
			origins: swappedWhileAnglemod,
			inputTopology: 'ansi',
			missingKeyPolicy: 'preserve'
		});
		expect(unanglemodded.previewRows[1][0].char).toBe('x');
		expect(unanglemodded.previewRows[2].slice(0, 5).map((cell) => cell.char)).toEqual([
			'z',
			'a',
			'c',
			'v',
			'b'
		]);
		expect(unanglemodded.modifiedSlots).toEqual(new Set(['1,0', '2,1']));
		expect(unanglemodded.modifications[0]?.ariaLabel).toBe('a swapped with x');
	});
});
