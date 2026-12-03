import type { KeyInfo } from '$lib/layout';
import { KEYBOARD_TOPOLOGIES, type LayoutPhysicalTopology } from '$lib/keyboardTopology';
import { DEFAULT_KEYBOARD_GEOMETRY, type KeyboardGeometry } from '$lib/keyboardGeometry';
import { SPLIT_COL } from '$lib/cmini/keyboard';

export const THUMB_ROW = 3;
/** Standard letter-row key count, always shown on the presentation keyboard. */
export const PREVIEW_MAIN_ROW_KEYS = 10;

/** One character in the monospace layout display; `slot` is `"row,col"` for real keys. */
export type DisplayCell = {
	char: string;
	slot: string | null;
	/** Physical presentation coordinate; authored slot remains stable for feedback. */
	displayColumn?: number;
	unavailableReason?: string;
};

type DisplayKeyInfo = {
	row: number;
	col: number;
	thumbHand?: 'l' | 'r';
	finger?: string;
};

type DisplayKeyEntry = {
	key: string;
	col: number;
	thumbHand?: 'l' | 'r';
	finger?: string;
};

/**
 * @param {string | undefined} finger
 * @returns {'left' | 'right' | null}
 */
function thumbHandFromFinger(finger: string | undefined): 'left' | 'right' | null {
	if (!finger || typeof finger !== 'string') return null;
	if (finger[0] === 'L') return 'left';
	if (finger[0] === 'R') return 'right';
	return null;
}

function resolveThumbSide(entry: DisplayKeyEntry, splitCol: number): 'left' | 'right' {
	if (entry.thumbHand === 'l') return 'left';
	if (entry.thumbHand === 'r') return 'right';
	const fromFinger = thumbHandFromFinger(entry.finger);
	if (fromFinger) return fromFinger;
	return entry.col < splitCol ? 'left' : 'right';
}

/**
 * @param {DisplayKeyEntry[]} entries
 * @param {number} splitCol
 */
function splitThumbEntries(entries: DisplayKeyEntry[], splitCol: number) {
	const left: DisplayKeyEntry[] = [];
	const right: DisplayKeyEntry[] = [];
	for (const entry of entries) {
		if (resolveThumbSide(entry, splitCol) === 'left') {
			left.push(entry);
		} else {
			right.push(entry);
		}
	}
	left.sort((a, b) => a.col - b.col);
	right.sort((a, b) => a.col - b.col);
	return { left, right };
}

/**
 * Thumb columns aligned with index-finger home positions (cols 3 and 6).
 * Left: 1 key → col 3; 2 keys → cols 3–4; 3 keys → cols 2–4; …
 * Right: 1 key → col 6; 2 keys → cols 6–7; 3 keys → cols 6–8; …
 */
export function thumbTargetColumns(hand: 'left' | 'right', count: number): number[] {
	if (count === 0) return [];

	if (hand === 'left') {
		if (count === 1) return [3];
		const startCol = 4 - (count - 1);
		return Array.from({ length: count }, (_, i) => startCol + i);
	}

	const start = 6;
	return Array.from({ length: count }, (_, i) => start + i);
}

/** Shift ANSI/stagger thumbs a half column so they sit between bottom-row index keys. */
export function ansiThumbDisplayColumn(gridColumn: number): number {
	return gridColumn - 0.5;
}

export function ansiThumbOffsetCss(displayColumn: number, sizeVar: string, gapVar: string): string {
	return `calc(${sizeVar} * ${displayColumn + 0.68} + ${gapVar} * ${displayColumn})`;
}

/**
 * Split rendered thumb keys by assigned hand and slot, not by character.
 * Duplicate letters on both thumbs stay on their own sides.
 */
export function splitThumbDisplayKeys<T extends { char: string; slot: string }>(
	keys: readonly T[],
	thumbKeysByHand: { l: { key: string; col: number }[]; r: { key: string; col: number }[] }
): { left: T[]; right: T[] } {
	const left: T[] = [];
	const right: T[] = [];
	for (const key of keys) {
		if (thumbDisplayKeyHand(key, thumbKeysByHand) === 'r') right.push(key);
		else left.push(key);
	}
	return { left, right };
}

function thumbDisplayKeyHand(
	key: { char: string; slot: string },
	thumbKeysByHand: { l: { key: string; col: number }[]; r: { key: string; col: number }[] }
): 'l' | 'r' {
	const parsed = parseDisplaySlot(key.slot);
	const lower = key.char.toLowerCase();
	if (!parsed) return 'l';
	const onRight = thumbKeysByHand.r.some(
		(entry) => entry.col === parsed.col && entry.key === lower
	);
	const onLeft = thumbKeysByHand.l.some((entry) => entry.col === parsed.col && entry.key === lower);
	if (onRight !== onLeft) return onRight ? 'r' : 'l';
	return parsed.col >= SPLIT_COL ? 'r' : 'l';
}

function parseDisplaySlot(slot: string): { row: number; col: number } | null {
	const match = /^(\d+),(\d+)$/.exec(slot);
	if (!match) return null;
	return { row: Number(match[1]), col: Number(match[2]) };
}

function emptyPreviewKey(row: number, col: number): DisplayCell {
	return { char: '', slot: `${row},${col}` };
}

/**
 * Keep presentation-keyboard geometry when a board is sparse: always include
 * the 10 keys on each letter row, and fill unassigned slots between (and
 * before) letters so remaining keys stay in their physical columns.
 */
export function fillPreviewKeyboardRows(rows: readonly DisplayCell[][]): DisplayCell[][] {
	const keysByRow = new Map<number, Map<number, DisplayCell>>();
	for (const row of rows) {
		for (const cell of row) {
			if (!cell.slot) continue;
			const parsed = parseDisplaySlot(cell.slot);
			if (!parsed) continue;
			let columns = keysByRow.get(parsed.row);
			if (!columns) {
				columns = new Map();
				keysByRow.set(parsed.row, columns);
			}
			columns.set(parsed.col, { char: cell.char, slot: cell.slot });
		}
	}

	for (let row = 0; row < THUMB_ROW; row++) {
		let columns = keysByRow.get(row);
		if (!columns) {
			columns = new Map();
			keysByRow.set(row, columns);
		}
		for (let col = 0; col < PREVIEW_MAIN_ROW_KEYS; col++) {
			if (!columns.has(col)) columns.set(col, emptyPreviewKey(row, col));
		}
	}

	return [...keysByRow.keys()]
		.sort((left, right) => left - right)
		.map((rowNumber) => {
			const columns = keysByRow.get(rowNumber) ?? new Map();
			if (rowNumber >= THUMB_ROW) {
				return [...columns.entries()]
					.sort((left, right) => left[0] - right[0])
					.map(([, cell]) => cell);
			}
			const maxCol = Math.max(PREVIEW_MAIN_ROW_KEYS - 1, ...columns.keys());
			return Array.from({ length: maxCol + 1 }, (_, col) => {
				return columns.get(col) ?? emptyPreviewKey(rowNumber, col);
			});
		});
}

function thumbHandForSlot(
	layout: {
		keys?: Record<string, DisplayKeyInfo | KeyInfo>;
		thumbKeysByHand?: { l: { key: string; col: number }[]; r: { key: string; col: number }[] };
	},
	row: number,
	col: number,
	char: string
): 'l' | 'r' | undefined {
	const unique = layout.keys?.[char];
	if (unique && unique.row === row && unique.col === col) return unique.thumbHand;
	if (row < THUMB_ROW || !layout.thumbKeysByHand) return undefined;
	const lower = char.toLowerCase();
	if (layout.thumbKeysByHand.l.some((entry) => entry.col === col && entry.key === lower)) {
		return 'l';
	}
	if (layout.thumbKeysByHand.r.some((entry) => entry.col === col && entry.key === lower)) {
		return 'r';
	}
	return undefined;
}

function displayEntriesByRow(layout: {
	keys?: Record<string, DisplayKeyInfo | KeyInfo>;
	positionBySlot?: Map<string, string>;
	thumbKeysByHand?: { l: { key: string; col: number }[]; r: { key: string; col: number }[] };
}): Record<number, DisplayKeyEntry[]> {
	const rows: Record<number, DisplayKeyEntry[]> = {};
	const add = (key: string, info: DisplayKeyInfo) => {
		if (typeof info.row !== 'number' || typeof info.col !== 'number') return;
		if (!rows[info.row]) rows[info.row] = [];
		rows[info.row].push({
			key,
			col: info.col,
			thumbHand: info.thumbHand,
			finger: 'finger' in info ? info.finger : undefined
		});
	};

	if (layout.positionBySlot && layout.positionBySlot.size > 0) {
		for (const [slot, char] of layout.positionBySlot) {
			const parsed = parseDisplaySlot(slot);
			if (!parsed) continue;
			const unique = layout.keys?.[char];
			const matchesUnique = Boolean(
				unique && unique.row === parsed.row && unique.col === parsed.col
			);
			add(char, {
				row: parsed.row,
				col: parsed.col,
				thumbHand: thumbHandForSlot(layout, parsed.row, parsed.col, char),
				finger:
					matchesUnique && unique && 'finger' in unique
						? (unique.finger as string | undefined)
						: undefined
			});
		}
		return rows;
	}

	if (!layout.keys || typeof layout.keys !== 'object') return rows;
	for (const [key, info] of Object.entries(layout.keys)) {
		if (!info) continue;
		add(key, info);
	}
	return rows;
}

/**
 * Widest main-grid column, including duplicate letters that share a character.
 * Ortho previews use this so extra keys extend the right half instead of collapsing.
 */
export function layoutMainRowMaxColumn(layout: {
	keys?: Record<string, { row: number; col: number }>;
	positionBySlot?: Map<string, string>;
}): number {
	let max = 9;
	if (layout.positionBySlot && layout.positionBySlot.size > 0) {
		for (const slot of layout.positionBySlot.keys()) {
			const parsed = parseDisplaySlot(slot);
			if (parsed && parsed.row < THUMB_ROW) max = Math.max(max, parsed.col);
		}
		return max;
	}
	for (const info of Object.values(layout.keys ?? {})) {
		if (info.row < THUMB_ROW) max = Math.max(max, info.col);
	}
	return max;
}

function cell(char: string, slot: string | null = null): DisplayCell {
	return { char, slot };
}

function joinDisplayRowCells(
	slotChars: Array<{ char: string; slot: string | null } | undefined>,
	splitCol: number,
	minCol = 0
): DisplayCell[] {
	const occupiedMax = slotChars.reduce(
		(max, entry, i) => (entry !== undefined && entry.char !== ' ' ? i : max),
		0
	);
	const maxCol = Math.max(minCol, occupiedMax);
	const filled = Array.from(
		{ length: maxCol + 1 },
		(_, i) => slotChars[i] ?? { char: ' ', slot: null }
	);
	const left = filled.slice(0, splitCol);
	const right = filled.slice(splitCol);
	const out: DisplayCell[] = [];
	for (let i = 0; i < left.length; i++) {
		if (i > 0) out.push(cell(' '));
		out.push(cell(left[i].char, left[i].slot));
	}
	out.push(cell(' '), cell(' '));
	for (let i = 0; i < right.length; i++) {
		if (i > 0) out.push(cell(' '));
		out.push(cell(right[i].char, right[i].slot));
	}
	return out;
}

/**
 * Place thumb keys under index-finger home columns (left col 3, right col 6).
 */
function formatThumbRowCells(
	entries: DisplayKeyEntry[],
	rowNum: number,
	splitCol: number,
	mainRowMaxCol: number
): DisplayCell[] {
	const { left, right } = splitThumbEntries(entries, splitCol);
	const maxCol = Math.max(mainRowMaxCol, 9, ...entries.map((entry) => entry.col));
	const slots: Array<{ char: string; slot: string | null } | undefined> = Array.from(
		{ length: maxCol + 1 },
		() => undefined
	);

	const leftCols = thumbTargetColumns('left', left.length);
	const rightCols = thumbTargetColumns('right', right.length);

	for (let i = 0; i < left.length; i++) {
		const entry = left[i];
		slots[leftCols[i]] = { char: entry.key, slot: `${rowNum},${entry.col}` };
	}
	for (let i = 0; i < right.length; i++) {
		const entry = right[i];
		slots[rightCols[i]] = { char: entry.key, slot: `${rowNum},${entry.col}` };
	}

	for (let i = 0; i < slots.length; i++) {
		if (!slots[i]) slots[i] = { char: ' ', slot: null };
	}

	return joinDisplayRowCells(slots, splitCol, mainRowMaxCol);
}

function indentCells(count: number): DisplayCell[] {
	return Array.from({ length: count }, () => cell(' '));
}

/**
 * Monospace layout rows with optional `"row,col"` slots for per-key styling.
 * Keep in sync with historical sync-time formatting (thumb packing + stagger/angle indents).
 */
export function computeDisplayRows(
	layout: {
		physicalTopology?: LayoutPhysicalTopology;
		keys?: Record<string, DisplayKeyInfo | KeyInfo>;
		positionBySlot?: Map<string, string>;
		thumbKeysByHand?: { l: { key: string; col: number }[]; r: { key: string; col: number }[] };
	},
	geometry: KeyboardGeometry = DEFAULT_KEYBOARD_GEOMETRY,
	splitCol = SPLIT_COL
): DisplayCell[][] {
	const rows = displayEntriesByRow(layout);
	if (Object.keys(rows).length === 0) {
		return [];
	}

	const isAnsiDisplay = geometry === 'row-stagger';

	let mainRowMaxCol = 0;
	for (const [row, entries] of Object.entries(rows)) {
		if (Number(row) >= THUMB_ROW) continue;
		for (const { col } of entries) {
			mainRowMaxCol = Math.max(mainRowMaxCol, col);
		}
	}

	const out = Object.keys(rows)
		.sort((a, b) => Number(a) - Number(b))
		.map((row) => {
			const rowNum = Number(row);
			const entries = rows[rowNum];

			let rowCells: DisplayCell[];
			let firstColumn = 0;
			if (rowNum >= THUMB_ROW) {
				rowCells = formatThumbRowCells(entries, rowNum, splitCol, mainRowMaxCol);
			} else {
				const physicalKeys =
					isAnsiDisplay && layout.physicalTopology
						? KEYBOARD_TOPOLOGIES[layout.physicalTopology.topology].keys
						: undefined;
				const positioned = entries.map(({ key, col }) => {
					const slot = `${rowNum},${col}`;
					const physicalId = layout.physicalTopology?.keyBySlot.get(slot);
					const column = physicalKeys?.find((key) => key.id === physicalId)?.column ?? col;
					return { char: key, slot, column };
				});
				firstColumn = Math.min(0, ...positioned.map((key) => key.column));
				const r: Array<{ char: string; slot: string | null } | undefined> = [];
				for (const { char, slot, column } of positioned) {
					r[column - firstColumn] = { char, slot };
				}
				rowCells = joinDisplayRowCells(r, splitCol - firstColumn);
			}

			if (isAnsiDisplay) {
				if (rowNum === 1) {
					return [...indentCells(1), ...rowCells];
				} else if (rowNum === 2) {
					return [...indentCells(2 + firstColumn * 2), ...rowCells];
				} else if (rowNum >= THUMB_ROW) {
					// Match home-row indent so thumb keys line up with index columns above
					return [...indentCells(1), ...rowCells];
				}
			}

			return rowCells;
		});

	// Match computeDisplayValue: trim leading whitespace on first row, drop trailing empty rows.
	if (out.length === 0) return out;

	const first = out[0];
	let start = 0;
	while (start < first.length && first[start].char === ' ' && first[start].slot === null) {
		start++;
	}
	out[0] = first.slice(start);

	while (out.length > 0 && out[out.length - 1].every((c) => c.char === ' ' && c.slot === null)) {
		out.pop();
	}

	return out;
}

/**
 * Computes the monospace display string for a layout from key positions.
 */
export function computeDisplayValue(
	layout: {
		physicalTopology?: LayoutPhysicalTopology;
		keys?: Record<string, DisplayKeyInfo | KeyInfo>;
		positionBySlot?: Map<string, string>;
		thumbKeysByHand?: { l: { key: string; col: number }[]; r: { key: string; col: number }[] };
	},
	geometry: KeyboardGeometry = DEFAULT_KEYBOARD_GEOMETRY,
	splitCol = SPLIT_COL
): string {
	return computeDisplayRows(layout, geometry, splitCol)
		.map((row) => row.map((c) => c.char).join(''))
		.join('\n');
}

function rotateBottomRowLeftHandCells(
	rows: DisplayCell[][],
	direction: 'left' | 'right'
): DisplayCell[][] {
	if (rows.length <= 2) return rows;

	const originalRow = rows[2];
	const leading: DisplayCell[] = [];
	const tokens: DisplayCell[] = [];
	const trailing: DisplayCell[] = [];

	let i = 0;
	while (i < originalRow.length && originalRow[i].char === ' ' && originalRow[i].slot === null) {
		leading.push(originalRow[i]);
		i++;
	}
	let j = originalRow.length - 1;
	while (j >= i && originalRow[j].char === ' ' && originalRow[j].slot === null) {
		trailing.unshift(originalRow[j]);
		j--;
	}

	const middle = originalRow.slice(i, j + 1);
	for (const c of middle) {
		if (c.slot !== null) tokens.push(c);
	}

	if (tokens.length < SPLIT_COL) return rows;

	const transformedCharacters =
		direction === 'left'
			? [tokens[1].char, tokens[2].char, tokens[3].char, tokens[4].char, tokens[0].char]
			: [tokens[4].char, tokens[0].char, tokens[1].char, tokens[2].char, tokens[3].char];
	const transformed = tokens.map((token, index) => ({
		...token,
		char: transformedCharacters[index] ?? token.char
	}));

	const rebuilt: DisplayCell[] = [...leading];
	for (let t = 0; t < transformed.length; t++) {
		rebuilt.push(transformed[t]);
		if (t === SPLIT_COL - 1) {
			rebuilt.push(cell(' '), cell(' '));
		} else if (t < transformed.length - 1) {
			rebuilt.push(cell(' '));
		}
	}
	rebuilt.push(...trailing);

	return [...rows.slice(0, 2), rebuilt, ...rows.slice(3)];
}

/** Anglemod left-rotate of bottom-row left hand, preserving slot metadata. */
export function applyAnglemodToDisplayRows(rows: DisplayCell[][]): DisplayCell[][] {
	return rotateBottomRowLeftHandCells(rows, 'left');
}

/** Undo anglemod on structured rows. */
export function removeAnglemodFromDisplayRows(rows: DisplayCell[][]): DisplayCell[][] {
	return rotateBottomRowLeftHandCells(rows, 'right');
}

/** Return the 5 bottom-row left-hand physical slots rotated by Anglemod, or `[]` if unavailable. */
export function getAnglemodBottomRowSlots(rows: readonly (readonly DisplayCell[])[]): string[] {
	if (rows.length <= 2) return [];
	const slots: string[] = [];
	for (const cell of rows[2]) {
		if (cell.slot !== null) slots.push(cell.slot);
	}
	return slots.length >= SPLIT_COL ? slots.slice(0, SPLIT_COL) : [];
}

/** Map a physical display slot to the logical (un-anglemodded) slot occupying it during Anglemod. */
export function logicalSlotForAnglemodDisplaySlot(
	displaySlot: string,
	anglemodSlots: readonly string[]
): string {
	if (anglemodSlots.length < SPLIT_COL) return displaySlot;
	const index = anglemodSlots.indexOf(displaySlot);
	if (index === -1) return displaySlot;
	return anglemodSlots[(index + 1) % SPLIT_COL];
}

/** Map a logical (un-anglemodded) slot to its current display slot while Anglemod is active. */
export function displaySlotForAnglemodLogicalSlot(
	logicalSlot: string,
	anglemodSlots: readonly string[]
): string {
	if (anglemodSlots.length < SPLIT_COL) return logicalSlot;
	const index = anglemodSlots.indexOf(logicalSlot);
	if (index === -1) return logicalSlot;
	return anglemodSlots[(index + SPLIT_COL - 1) % SPLIT_COL];
}

export function displayRowsToString(rows: DisplayCell[][]): string {
	return rows.map((row) => row.map((c) => c.char).join('')).join('\n');
}

/** True when this slot's character differs from the reference layout. */
export function isSimilarDiffSlot(
	slot: string | null,
	char: string,
	referencePositions: Map<string, string> | null | undefined
): boolean {
	if (!slot || !referencePositions) return false;
	const referenceChar = referencePositions.get(slot);
	if (referenceChar === undefined) return true;
	return referenceChar !== char;
}
