import { expect, test } from 'bun:test';
import {
	inferCatalogKeyboardTopology,
	validateCatalogKeyboardTopology
} from '$lib/catalogKeyboardTopologies';
import { decodeLayout } from '$lib/layoutCodec';
import { resolvePhysicalKeys } from '$lib/keyboardTopology';

function positions(rows: string[]) {
	return rows.flatMap((row, r) =>
		[...row].flatMap((char, col) => (char === ' ' ? [] : [{ char, row: r, col }]))
	);
}
const burnt = [" flrbk'wou.", ' shntmgyaei,', 'zjxvdqpc'];
const ring = [" jhrbk'wou.", ' slntmgyaie', 'zfxvdqpc ,'];
function slots(rows: string[]) {
	return new Map(positions(rows).map((key) => [`${key.row},${key.col}`, key.char]));
}

test('new ISO names, letter changes, ring variants and holes require no registry entries', () => {
	for (const name of ['burnt-iso', 'future-layout-iso', 'future-isomtr']) {
		for (const rows of [burnt, ring, [' flhbqjwau.', ' srntkgyoie', "zvxdm pc',"]]) {
			expect(inferCatalogKeyboardTopology(name, slots(rows))).toEqual({
				topology: 'iso',
				coordinates: 'offset-v1'
			});
		}
	}
	expect(
		inferCatalogKeyboardTopology('future-ansi', slots([burnt[0], burnt[1], ' jxvdqpcz']))?.topology
	).toBe('ansi');
});

test('markers and coordinate structure must agree; sparse and ordinary grids are untouched', () => {
	expect(
		inferCatalogKeyboardTopology('stand-iso', slots(['fmpwvzjou.', 'stndyxraei', "qkbcglh'/,"]))
	).toBeUndefined();
	expect(inferCatalogKeyboardTopology('example-ortho', slots(burnt))).toBeUndefined();
	expect(inferCatalogKeyboardTopology('no-marker', slots(burnt))).toBeUndefined();
	expect(inferCatalogKeyboardTopology('example-ansi', slots(burnt))).toBeUndefined();
	expect(
		inferCatalogKeyboardTopology('example-iso', slots([burnt[0], ' shntmgyae', burnt[2]]))
	).toBeUndefined();
	expect(
		inferCatalogKeyboardTopology('example-iso', slots([burnt[0], burnt[1], burnt[2] + '    /']))
	).toBeUndefined();
	for (const invalid of [
		null,
		{},
		{ topology: 'iso', coordinates: 'future' },
		{ topology: 'ortho', coordinates: 'offset-v1' }
	]) {
		expect(validateCatalogKeyboardTopology(invalid, slots(burnt))).toBeUndefined();
	}
});

test('sync publishes metadata and current/legacy clients preserve authored slots and fingers', () => {
	const source = {
		name: 'brand-new-iso',
		user: '1',
		positions: positions(ring).map((key) => ({ ...key, finger: 'LP' }))
	};
	const result = Bun.spawnSync([
		process.execPath,
		'-e',
		`import {encodeLayout} from './bin/layout-codec.js'; console.log(JSON.stringify(encodeLayout(${JSON.stringify(source)})));`
	]);
	expect(result.exitCode).toBe(0);
	const wire = JSON.parse(result.stdout.toString());
	expect(wire[9].keyboardTopology).toEqual({ topology: 'iso', coordinates: 'offset-v1' });
	for (const entry of [wire, [wire[0], wire[1], ...wire.slice(3)]]) {
		const layout = decodeLayout(entry);
		expect(layout.positionBySlot.get('2,9')).toBe(',');
		expect(layout.fingerBySlot?.get('2,9')).toBe('LP');
		expect(resolvePhysicalKeys(layout, 'iso').get('1,1')?.inputSlot).toBe('1,0');
		expect(resolvePhysicalKeys(layout, 'iso').get('2,0')?.physicalId).toBe('IntlBackslash');
		expect(resolvePhysicalKeys(layout, 'ansi', 'preserve').get('2,0')?.inputSlot).toBeUndefined();
		expect(resolvePhysicalKeys(layout, 'ansi', 'shift').get('2,0')?.inputSlot).toBe('2,0');
	}
	// Explicit, valid metadata is independent of the display name.
	wire[0] = 'renamed without a marker';
	expect(decodeLayout(wire).physicalTopology?.topology).toBe('iso');
	wire[9].keyboardTopology.coordinates = 'future';
	expect(decodeLayout(wire).physicalTopology).toBeUndefined();
	// Old published catalogs get identical behavior from the shared fallback.
	wire[0] = 'brand-new-iso';
	delete wire[9].keyboardTopology;
	expect(decodeLayout(wire).physicalTopology?.topology).toBe('iso');
});

function offsetHomeFingers(rows: string[]): Map<string, string> {
	const fingerByCol: Record<number, string> = {
		1: 'LP',
		2: 'LR',
		3: 'LM',
		4: 'LI',
		5: 'LI',
		6: 'RI',
		7: 'RI',
		8: 'RM',
		9: 'RR',
		10: 'RP'
	};
	const map = new Map<string, string>();
	for (const key of positions(rows)) {
		const finger = key.row === 2 && key.col === 0 ? 'LP' : fingerByCol[key.col];
		if (finger) map.set(`${key.row},${key.col}`, finger);
	}
	return map;
}

test('unmarked offset-v1 ANSI and ISO layouts infer topology from canonical home-row fingers', () => {
	const bagelAdaptive = [' yldwvqfouy', " mrtsg'nai*", ' zjkcph.,x'];
	const bagelAdaptiveFingers = offsetHomeFingers(bagelAdaptive);
	expect(
		inferCatalogKeyboardTopology('bagel-adaptive', slots(bagelAdaptive), bagelAdaptiveFingers)
	).toEqual({
		topology: 'ansi',
		coordinates: 'offset-v1'
	});

	const bagelIso = [' yldwvqfouY/', " mrtsgjnai*'", 'zxkcbph.,;'];
	const bagelIsoFingers = offsetHomeFingers(bagelIso);
	expect(inferCatalogKeyboardTopology('bagel', slots(bagelIso), bagelIsoFingers)).toEqual({
		topology: 'iso',
		coordinates: 'offset-v1'
	});

	// Pinkyless layouts starting at column 1 assign LR (not LP) to column 1 and stay unprojected.
	const pinkyless = [" mrlb'fou", ' tnscyhai', ' kgwvp.,'];
	const pinkylessFingers = new Map(
		positions(pinkyless).map((key) => {
			const finger = ['LR', 'LM', 'LI', 'LI', 'RI', 'RI', 'RM', 'RR'][key.col - 1] ?? 'LR';
			return [`${key.row},${key.col}`, finger] as const;
		})
	);
	expect(
		inferCatalogKeyboardTopology('pinkyless', slots(pinkyless), pinkylessFingers)
	).toBeUndefined();

	// Contradictory explicit name markers still fail even with canonical offset fingers.
	expect(
		inferCatalogKeyboardTopology('example-ansi', slots(bagelIso), bagelIsoFingers)
	).toBeUndefined();

	// Decode and encode paths agree for unmarked finger-verified layouts.
	const source = {
		name: 'bagel-adaptive',
		user: '1',
		positions: positions(bagelAdaptive).map((key) => ({
			...key,
			finger: bagelAdaptiveFingers.get(`${key.row},${key.col}`)
		}))
	};
	const result = Bun.spawnSync([
		process.execPath,
		'-e',
		`import {encodeLayout} from './bin/layout-codec.js'; console.log(JSON.stringify(encodeLayout(${JSON.stringify(source)})));`
	]);
	expect(result.exitCode).toBe(0);
	const wire = JSON.parse(result.stdout.toString());
	expect(wire[9].keyboardTopology).toEqual({ topology: 'ansi', coordinates: 'offset-v1' });

	// Simulate legacy catalog without keyboardTopology extension.
	delete wire[9].keyboardTopology;
	const decoded = decodeLayout(wire);
	expect(decoded.physicalTopology?.topology).toBe('ansi');
	expect(resolvePhysicalKeys(decoded, 'ansi').get('1,1')?.inputSlot).toBe('1,0');
	expect(resolvePhysicalKeys(decoded, 'ansi').get('1,1')?.column).toBe(0);

	// ISO layout maps 2,0 to IntlBackslash without requiring -iso in the name.
	const isoSource = {
		name: 'bagel',
		user: '1',
		positions: positions(bagelIso).map((key) => ({
			...key,
			finger: bagelIsoFingers.get(`${key.row},${key.col}`)
		}))
	};
	const isoResult = Bun.spawnSync([
		process.execPath,
		'-e',
		`import {encodeLayout} from './bin/layout-codec.js'; console.log(JSON.stringify(encodeLayout(${JSON.stringify(isoSource)})));`
	]);
	expect(isoResult.exitCode).toBe(0);
	const isoWire = JSON.parse(isoResult.stdout.toString());
	expect(isoWire[9].keyboardTopology).toEqual({ topology: 'iso', coordinates: 'offset-v1' });
	delete isoWire[9].keyboardTopology;
	const decodedIso = decodeLayout(isoWire);
	expect(decodedIso.physicalTopology?.topology).toBe('iso');
	expect(resolvePhysicalKeys(decodedIso, 'iso').get('2,0')?.physicalId).toBe('IntlBackslash');
});

test('sparse upper-row and inner-index offset-v1 layouts infer topology while preserving holes', () => {
	const bagel13332 = [' yldw  fouy', " mrtsg'nai*", '  xkcbph.,'];
	const bagel13332Fingers = offsetHomeFingers(bagel13332);
	expect(inferCatalogKeyboardTopology('bagel-13332', slots(bagel13332), bagel13332Fingers)).toEqual(
		{
			topology: 'ansi',
			coordinates: 'offset-v1'
		}
	);

	const mint = [' fpdg  juoy', ' sntm  reai', 'vbkcw lhzxq'];
	const mintFingers = offsetHomeFingers(mint);
	expect(inferCatalogKeyboardTopology('mint', slots(mint), mintFingers)).toEqual({
		topology: 'iso',
		coordinates: 'offset-v1'
	});

	// Fewer than 6 top-row keys remains rejected as too sparse.
	const tooSparseTop = ['  ldw   ou ', " mrtsg'nai*", '  xkcbph.,'];
	expect(
		inferCatalogKeyboardTopology('too-sparse', slots(tooSparseTop), offsetHomeFingers(tooSparseTop))
	).toBeUndefined();
});
