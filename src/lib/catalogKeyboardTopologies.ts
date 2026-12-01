/** Catalog metadata describes a coordinate convention, not the user's hardware. */
export type CatalogKeyboardTopology = {
	topology: 'ansi' | 'iso';
	coordinates: 'offset-v1';
};

/** Canonical home-row finger signature for AKL's 1-column-shifted offset coordinates. */
const OFFSET_HOME_ROW_FINGERS = [
	['1,1', 'LP'],
	['1,2', 'LR'],
	['1,3', 'LM'],
	['1,4', 'LI'],
	['1,7', 'RI'],
	['1,8', 'RM'],
	['1,9', 'RR'],
	['1,10', 'RP']
] as const;

function hasOffsetHomeRowFingers(fingers?: ReadonlyMap<string, string>): boolean {
	if (!fingers) return false;
	return OFFSET_HOME_ROW_FINGERS.every(([slot, finger]) => fingers.get(slot) === finger);
}

/**
 * AKL's offset convention reserves column 0 for the ISO key and starts the upper
 * rows at 1. Require both structure and either a matching name marker or canonical
 * offset home-row finger assignments so pinkyless/ordinary grids are never misread.
 */
export function inferCatalogKeyboardTopology(
	name: string,
	positions: ReadonlyMap<string, string>,
	fingers?: ReadonlyMap<string, string>
): CatalogKeyboardTopology | undefined {
	const marker = /(?:^|-)(ansi|iso|isomtr)$/i.exec(name)?.[1]?.toLowerCase();
	if (marker) {
		const candidate: CatalogKeyboardTopology = {
			topology: marker === 'ansi' ? 'ansi' : 'iso',
			coordinates: 'offset-v1'
		};
		return validateCatalogKeyboardTopology(candidate, positions);
	}
	if (!hasOffsetHomeRowFingers(fingers)) return undefined;
	const candidate: CatalogKeyboardTopology = {
		topology: positions.has('2,0') ? 'iso' : 'ansi',
		coordinates: 'offset-v1'
	};
	return validateCatalogKeyboardTopology(candidate, positions);
}

/** Validate metadata against the source coordinates, including intentional holes. */
export function validateCatalogKeyboardTopology(
	value: unknown,
	positions: ReadonlyMap<string, string>
): CatalogKeyboardTopology | undefined {
	if (!value || typeof value !== 'object') return undefined;
	if (!('coordinates' in value) || value.coordinates !== 'offset-v1') return undefined;
	if (!('topology' in value) || (value.topology !== 'ansi' && value.topology !== 'iso'))
		return undefined;
	if (positions.has('0,0') || positions.has('1,0')) return undefined;
	for (const [slot] of OFFSET_HOME_ROW_FINGERS) {
		if (!positions.has(slot)) return undefined;
	}
	if (positions.has('2,0') !== (value.topology === 'iso')) return undefined;
	let row0Keys = 0;
	let bottomKeys = 0;
	for (const slot of positions.keys()) {
		const [row, col] = slot.split(',').map(Number);
		if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0) return undefined;
		if (row >= 3) continue;
		if (col > [13, 11, 10][row]) return undefined;
		if (row === 0) row0Keys++;
		if (row === 2) bottomKeys++;
	}
	if (row0Keys < 6 || bottomKeys < 6) return undefined;
	return { topology: value.topology, coordinates: 'offset-v1' };
}
