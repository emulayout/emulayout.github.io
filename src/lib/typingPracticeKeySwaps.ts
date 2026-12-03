import { SPLIT_COL } from '$lib/cmini/keyboard';
import {
	KEYBOARD_TOPOLOGIES,
	type KeyboardTopologyId,
	type MissingKeyPolicy
} from '$lib/keyboardTopology';
import type { KeyInfo, LayoutData, ThumbKeyEntry } from '$lib/layout';
import {
	displayRowsToString,
	displaySlotForAnglemodLogicalSlot,
	logicalSlotForAnglemodDisplaySlot,
	type DisplayCell
} from '$lib/layoutDisplay';
import { createLayoutTestKeyMaps, type LayoutTestKeyMaps } from '$lib/layoutTestEmulator';

/** Maps each modified current `slot` to the base `slot` whose key now occupies it. */
export type PracticeKeySlotOrigins = Readonly<Record<string, string>>;

export const PRACTICE_KEY_MODS_PARAM = 'mods';
export const PRACTICE_KEY_MODS_DISABLED_PARAM = 'modsOff';

export interface PracticeKeyModificationsUrlState {
	origins: PracticeKeySlotOrigins;
	disabled: boolean;
}

export const EMPTY_PRACTICE_KEY_MODIFICATIONS: PracticeKeyModificationsUrlState = {
	origins: {},
	disabled: false
};

export type PracticeKeyModification =
	| {
			id: string;
			kind: 'swap';
			keys: [string, string];
			slots: [string, string];
			ariaLabel: string;
	  }
	| {
			id: string;
			kind: 'move';
			key: string;
			targetKey?: string;
			targetSlotLabel?: string;
			slots: [string, string];
			ariaLabel: string;
	  };

export interface AppliedPracticeKeySwaps {
	layout: LayoutData;
	previewRows: DisplayCell[][];
	keyMaps: LayoutTestKeyMaps;
	modifiedSlots: ReadonlySet<string>;
	modifications: PracticeKeyModification[];
	hasInvalidOrigins: boolean;
}

interface SlotMeta {
	slot: string;
	char: string;
	rowNumber: number;
	colOrder: number;
	visualIndex: number;
}

function parseSlotCoordinates(slot: string): { row: number; col: number } | null {
	const match = /^(\d+),(\d+)$/.exec(slot);
	if (!match) return null;
	return { row: Number(match[1]), col: Number(match[2]) };
}

function compareSlotMeta(a: SlotMeta, b: SlotMeta): number {
	return a.rowNumber - b.rowNumber || a.colOrder - b.colOrder || a.slot.localeCompare(b.slot);
}

function formatPracticeSlotLabel(meta: SlotMeta): string {
	if (meta.rowNumber >= 3) {
		return meta.colOrder >= SPLIT_COL ? 'Right thumb' : 'Left thumb';
	}
	return `Row ${meta.rowNumber + 1}, key ${meta.visualIndex + 1}`;
}

/** Collect every slotted keycap character (including empty placeholder slots as `''`). */
export function collectPreviewSlotChars(
	previewRows: readonly (readonly DisplayCell[])[]
): Map<string, string> {
	const chars = new Map<string, string>();
	for (const row of previewRows) {
		for (const cell of row) {
			if (cell.slot !== null) {
				chars.set(cell.slot, cell.char);
			}
		}
	}
	return chars;
}

/**
 * Swap whatever is currently at `fromSlot` and `toSlot`, normalizing away
 * fixed points and redundant empty-slot / duplicate-character hops.
 */
export function swapPracticeKeySlots(
	origins: PracticeKeySlotOrigins,
	fromSlot: string,
	toSlot: string,
	baseCharBySlot: ReadonlyMap<string, string>
): PracticeKeySlotOrigins {
	if (fromSlot === toSlot || !baseCharBySlot.has(fromSlot) || !baseCharBySlot.has(toSlot)) {
		return origins;
	}

	const next: Record<string, string> = { ...origins };
	const fromOrigin = next[fromSlot] ?? fromSlot;
	const toOrigin = next[toSlot] ?? toSlot;
	next[fromSlot] = toOrigin;
	next[toSlot] = fromOrigin;

	for (const slot of Object.keys(next)) {
		if (next[slot] === slot) {
			delete next[slot];
		}
	}

	let simplified = true;
	while (simplified) {
		simplified = false;
		for (const slot of Object.keys(next)) {
			const origin = next[slot];
			if ((baseCharBySlot.get(origin) ?? '') !== (baseCharBySlot.get(slot) ?? '')) {
				continue;
			}
			const predecessor = Object.keys(next).find((candidate) => next[candidate] === slot);
			if (predecessor !== undefined) {
				if (origin === predecessor) {
					delete next[predecessor];
				} else {
					next[predecessor] = origin;
				}
			}
			delete next[slot];
			simplified = true;
			break;
		}
	}

	return next;
}

function buildSlotMetaMap(
	basePreviewRows: readonly (readonly DisplayCell[])[]
): Map<string, SlotMeta> {
	const metaMap = new Map<string, SlotMeta>();
	for (const row of basePreviewRows) {
		const slotted = row.filter(
			(cell): cell is DisplayCell & { slot: string } => cell.slot !== null
		);
		for (let visualIndex = 0; visualIndex < slotted.length; visualIndex++) {
			const cell = slotted[visualIndex];
			const parsed = parseSlotCoordinates(cell.slot);
			if (!parsed) continue;
			metaMap.set(cell.slot, {
				slot: cell.slot,
				char: cell.char,
				rowNumber: parsed.row,
				colOrder: cell.displayColumn ?? parsed.col,
				visualIndex
			});
		}
	}
	return metaMap;
}

/**
 * Revert one described modification by returning `modification.slots[0]` back to `modification.slots[1]`.
 * Swapping those two slots clears a 2-key swap, vacates an empty-slot move, and removes a single key from a longer cycle.
 */
export function revertPracticeKeyModification(
	origins: PracticeKeySlotOrigins,
	modification: Pick<PracticeKeyModification, 'slots'>,
	baseCharBySlot: ReadonlyMap<string, string>
): PracticeKeySlotOrigins {
	return swapPracticeKeySlots(
		origins,
		modification.slots[0],
		modification.slots[1],
		baseCharBySlot
	);
}

/**
 * Summarize active slot modifications into swaps (`a ↔ b`) and plain-language moves
 * (`e moved to o's spot` or moves into originally-empty slots).
 */
export function describePracticeKeyModifications(
	origins: PracticeKeySlotOrigins,
	basePreviewRows: readonly (readonly DisplayCell[])[]
): PracticeKeyModification[] {
	const slotMeta = buildSlotMetaMap(basePreviewRows);
	const destByOrigin = new Map<string, string>();
	for (const [currentSlot, originSlot] of Object.entries(origins)) {
		if (!slotMeta.has(currentSlot) || !slotMeta.has(originSlot)) continue;
		destByOrigin.set(originSlot, currentSlot);
	}
	if (destByOrigin.size === 0) return [];

	const orderedSlots = [...destByOrigin.keys()].sort((a, b) =>
		compareSlotMeta(slotMeta.get(a)!, slotMeta.get(b)!)
	);
	const visited = new Set<string>();
	const groups: { orderMeta: SlotMeta; entries: PracticeKeyModification[] }[] = [];

	for (const startSlot of orderedSlots) {
		if (visited.has(startSlot)) continue;
		const cycle: string[] = [];
		let cursor: string | undefined = startSlot;
		while (cursor !== undefined && !visited.has(cursor)) {
			visited.add(cursor);
			cycle.push(cursor);
			cursor = destByOrigin.get(cursor);
		}
		if (cycle.length < 2) continue;

		const emptyIndices = cycle
			.map((slot, index) => (slotMeta.get(slot)!.char === '' ? index : -1))
			.filter((index) => index >= 0);

		if (emptyIndices.length === 0) {
			let earliestIndex = 0;
			for (let i = 1; i < cycle.length; i++) {
				if (compareSlotMeta(slotMeta.get(cycle[i])!, slotMeta.get(cycle[earliestIndex])!) < 0) {
					earliestIndex = i;
				}
			}
			const rotated = [...cycle.slice(earliestIndex), ...cycle.slice(0, earliestIndex)];
			const orderMeta = slotMeta.get(rotated[0])!;
			if (rotated.length === 2) {
				const keys: [string, string] = [
					slotMeta.get(rotated[0])!.char,
					slotMeta.get(rotated[1])!.char
				];
				groups.push({
					orderMeta,
					entries: [
						{
							id: `swap:${rotated[0]}:${rotated[1]}`,
							kind: 'swap',
							keys,
							slots: [rotated[0], rotated[1]],
							ariaLabel: `${keys[0]} swapped with ${keys[1]}`
						}
					]
				});
			} else {
				const entries: PracticeKeyModification[] = [];
				for (let i = 0; i < rotated.length; i++) {
					const fromSlot = rotated[i];
					const toSlot = rotated[(i + 1) % rotated.length];
					const key = slotMeta.get(fromSlot)!.char;
					const targetKey = slotMeta.get(toSlot)!.char;
					entries.push({
						id: `move:${fromSlot}->${toSlot}`,
						kind: 'move',
						key,
						targetKey,
						slots: [fromSlot, toSlot],
						ariaLabel: `${key} moved to ${targetKey}'s spot`
					});
				}
				groups.push({ orderMeta, entries });
			}
			continue;
		}

		for (const emptyIndex of emptyIndices) {
			const chainSlots: string[] = [];
			let stepIndex = (emptyIndex + 1) % cycle.length;
			while (slotMeta.get(cycle[stepIndex])!.char !== '') {
				chainSlots.push(cycle[stepIndex]);
				stepIndex = (stepIndex + 1) % cycle.length;
				if (stepIndex === emptyIndex) break;
			}
			if (chainSlots.length === 0) continue;
			const targetEmptySlot = cycle[stepIndex];
			const entries: PracticeKeyModification[] = [];
			for (let i = 0; i < chainSlots.length; i++) {
				const fromSlot = chainSlots[i];
				const key = slotMeta.get(fromSlot)!.char;
				if (i < chainSlots.length - 1) {
					const toSlot = chainSlots[i + 1];
					const targetKey = slotMeta.get(toSlot)!.char;
					entries.push({
						id: `move:${fromSlot}->${toSlot}`,
						kind: 'move',
						key,
						targetKey,
						slots: [fromSlot, toSlot],
						ariaLabel: `${key} moved to ${targetKey}'s spot`
					});
				} else {
					const targetSlotLabel = formatPracticeSlotLabel(slotMeta.get(targetEmptySlot)!);
					entries.push({
						id: `move:${fromSlot}->${targetEmptySlot}`,
						kind: 'move',
						key,
						targetSlotLabel,
						slots: [fromSlot, targetEmptySlot],
						ariaLabel: `${key} moved to ${targetSlotLabel}`
					});
				}
			}
			groups.push({
				orderMeta: slotMeta.get(chainSlots[0])!,
				entries
			});
		}
	}

	groups.sort((a, b) => compareSlotMeta(a.orderMeta, b.orderMeta));
	return groups.flatMap((group) => group.entries);
}

/** Resolve the hardware physical key identity for an empty slot receiving a moved character. */
export function resolvePhysicalKeyIdForEmptyCell(
	targetTopology: KeyboardTopologyId,
	inputTopology: KeyboardTopologyId,
	missingKeyPolicy: MissingKeyPolicy,
	rowNumber: number,
	displayColumn: number
): string | undefined {
	if (rowNumber >= 3) return undefined;
	if (
		missingKeyPolicy === 'shift' &&
		targetTopology === 'iso' &&
		inputTopology === 'ansi' &&
		rowNumber === 2
	) {
		if (displayColumn === 0) return 'IntlBackslash';
		return KEYBOARD_TOPOLOGIES.ansi.keys.find(
			(candidate) => candidate.row === 2 && candidate.column === displayColumn - 1
		)?.id;
	}
	return KEYBOARD_TOPOLOGIES[targetTopology].keys.find(
		(candidate) => candidate.row === rowNumber && candidate.column === displayColumn
	)?.id;
}

function resolveBaseThumbHandBySlot(layout: LayoutData): Map<string, 'l' | 'r'> {
	const handBySlot = new Map<string, 'l' | 'r'>();
	for (const [slot, char] of layout.positionBySlot) {
		const parsed = parseSlotCoordinates(slot);
		if (!parsed || parsed.row < 3) continue;
		const lower = char.toLowerCase();
		const onLeft = layout.thumbKeysByHand.l.some(
			(entry) => entry.col === parsed.col && entry.key === lower
		);
		const onRight = layout.thumbKeysByHand.r.some(
			(entry) => entry.col === parsed.col && entry.key === lower
		);
		if (onRight && !onLeft) {
			handBySlot.set(slot, 'r');
		} else if (onLeft && !onRight) {
			handBySlot.set(slot, 'l');
		} else {
			const keyThumbHand = layout.keys[char]?.thumbHand;
			handBySlot.set(slot, keyThumbHand ?? (parsed.col >= SPLIT_COL ? 'r' : 'l'));
		}
	}
	return handBySlot;
}

/**
 * Apply temporary practice key swaps in base (un-anglemodded) slot coordinates,
 * then apply Anglemod physical rotation (`anglemodSlots`) on top, without mutating the card layout.
 */
export function applyPracticeKeySwaps(params: {
	layout: LayoutData;
	basePreviewRows: DisplayCell[][];
	keyMaps: LayoutTestKeyMaps;
	origins: PracticeKeySlotOrigins;
	inputTopology: KeyboardTopologyId;
	missingKeyPolicy: MissingKeyPolicy;
	anglemodSlots?: readonly string[];
}): AppliedPracticeKeySwaps {
	const {
		layout,
		basePreviewRows,
		keyMaps,
		origins,
		inputTopology,
		missingKeyPolicy,
		anglemodSlots = []
	} = params;
	const activeAnglemodSlots = anglemodSlots.length >= SPLIT_COL ? anglemodSlots : [];
	const originEntries = Object.entries(origins);
	if (originEntries.length === 0 && activeAnglemodSlots.length === 0) {
		return {
			layout,
			previewRows: basePreviewRows,
			keyMaps,
			modifiedSlots: new Set(),
			modifications: [],
			hasInvalidOrigins: false
		};
	}

	const baseCellBySlot = new Map<string, DisplayCell>();
	for (const row of basePreviewRows) {
		for (const cell of row) {
			if (cell.slot !== null) {
				baseCellBySlot.set(cell.slot, cell);
			}
		}
	}

	let hasInvalidOrigins = false;
	for (const [slot, originSlot] of originEntries) {
		if (!baseCellBySlot.has(slot) || !baseCellBySlot.has(originSlot)) {
			hasInvalidOrigins = true;
			break;
		}
	}

	if (hasInvalidOrigins && activeAnglemodSlots.length === 0) {
		return {
			layout,
			previewRows: basePreviewRows,
			keyMaps,
			modifiedSlots: new Set(),
			modifications: [],
			hasInvalidOrigins: true
		};
	}

	const effectivePreviewRows = basePreviewRows.map((row) =>
		row.map((cell) => {
			if (cell.slot === null) return cell;
			const logicalSlot =
				activeAnglemodSlots.length > 0
					? logicalSlotForAnglemodDisplaySlot(cell.slot, activeAnglemodSlots)
					: cell.slot;
			const originSlot = hasInvalidOrigins ? logicalSlot : (origins[logicalSlot] ?? logicalSlot);
			const nextChar = baseCellBySlot.get(originSlot)?.char ?? '';
			return nextChar === cell.char ? cell : { ...cell, char: nextChar };
		})
	);

	const baseThumbHandBySlot = resolveBaseThumbHandBySlot(layout);
	const positionBySlot = new Map<string, string>();
	const keys: Record<string, KeyInfo> = {};
	const thumbKeysByHand: { l: ThumbKeyEntry[]; r: ThumbKeyEntry[] } = { l: [], r: [] };
	const keyBySlot = layout.physicalTopology
		? new Map(layout.physicalTopology.keyBySlot)
		: undefined;

	for (const row of effectivePreviewRows) {
		for (const cell of row) {
			if (cell.slot === null || !cell.char) continue;
			const parsed = parseSlotCoordinates(cell.slot);
			if (!parsed) continue;
			positionBySlot.set(cell.slot, cell.char);
			if (parsed.row >= 3) {
				const thumbHand =
					baseThumbHandBySlot.get(cell.slot) ?? (parsed.col >= SPLIT_COL ? 'r' : 'l');
				keys[cell.char] = {
					row: parsed.row,
					col: parsed.col,
					thumbHand,
					hand: thumbHand
				};
				thumbKeysByHand[thumbHand].push({ key: cell.char.toLowerCase(), col: parsed.col });
			} else {
				const hand = (cell.displayColumn ?? parsed.col) >= SPLIT_COL ? 'r' : 'l';
				keys[cell.char] = {
					row: parsed.row,
					col: parsed.col,
					hand
				};
				if (keyBySlot && layout.physicalTopology && !keyBySlot.has(cell.slot)) {
					const physicalId = resolvePhysicalKeyIdForEmptyCell(
						layout.physicalTopology.topology,
						inputTopology,
						missingKeyPolicy,
						parsed.row,
						cell.displayColumn ?? parsed.col
					);
					if (physicalId) {
						keyBySlot.set(cell.slot, physicalId);
					}
				}
			}
		}
	}

	thumbKeysByHand.l.sort((a, b) => a.col - b.col);
	thumbKeysByHand.r.sort((a, b) => a.col - b.col);

	const effectiveLayout: LayoutData = {
		...layout,
		keys,
		positionBySlot,
		thumbKeysByHand,
		...(layout.physicalTopology && keyBySlot
			? {
					physicalTopology: {
						topology: layout.physicalTopology.topology,
						keyBySlot
					}
				}
			: {})
	};

	const effectiveKeyMaps = createLayoutTestKeyMaps(displayRowsToString(effectivePreviewRows), {
		layout: effectiveLayout,
		rows: effectivePreviewRows
	});

	const modifiedSlots = new Set<string>();
	if (!hasInvalidOrigins) {
		for (const logicalSlot of Object.keys(origins)) {
			modifiedSlots.add(
				activeAnglemodSlots.length > 0
					? displaySlotForAnglemodLogicalSlot(logicalSlot, activeAnglemodSlots)
					: logicalSlot
			);
		}
	}

	return {
		layout: effectiveLayout,
		previewRows: effectivePreviewRows,
		keyMaps: effectiveKeyMaps,
		modifiedSlots,
		modifications: hasInvalidOrigins
			? []
			: describePracticeKeyModifications(origins, basePreviewRows),
		hasInvalidOrigins
	};
}

function compareRawSlots(a: string, b: string): number {
	const parsedA = parseSlotCoordinates(a);
	const parsedB = parseSlotCoordinates(b);
	if (!parsedA || !parsedB) return a.localeCompare(b);
	return parsedA.row - parsedB.row || parsedA.col - parsedB.col;
}

/**
 * Serialize slot origin mappings into a canonical cycle string (`row.col-row.col_...`).
 * Disjoint cycles are rotated to their smallest `(row, col)` slot and sorted.
 */
export function serializePracticeKeyOriginsParam(origins: PracticeKeySlotOrigins): string {
	const destByOrigin = new Map<string, string>();
	for (const [currentSlot, originSlot] of Object.entries(origins)) {
		if (
			currentSlot === originSlot ||
			!parseSlotCoordinates(currentSlot) ||
			!parseSlotCoordinates(originSlot)
		) {
			continue;
		}
		destByOrigin.set(originSlot, currentSlot);
	}
	if (destByOrigin.size === 0) return '';

	const orderedOrigins = [...destByOrigin.keys()].sort(compareRawSlots);
	const visited = new Set<string>();
	const cycles: { startSlot: string; encoded: string }[] = [];

	for (const startSlot of orderedOrigins) {
		if (visited.has(startSlot)) continue;
		const cycle: string[] = [];
		let cursor: string | undefined = startSlot;
		while (cursor !== undefined && !visited.has(cursor)) {
			visited.add(cursor);
			cycle.push(cursor);
			cursor = destByOrigin.get(cursor);
		}
		if (cycle.length < 2 || cursor !== startSlot) continue;

		let earliestIndex = 0;
		for (let i = 1; i < cycle.length; i++) {
			if (compareRawSlots(cycle[i], cycle[earliestIndex]) < 0) {
				earliestIndex = i;
			}
		}
		const rotated = [...cycle.slice(earliestIndex), ...cycle.slice(0, earliestIndex)];
		const encoded = rotated
			.map((slot) => {
				const parsed = parseSlotCoordinates(slot)!;
				return `${parsed.row}.${parsed.col}`;
			})
			.join('-');
		cycles.push({ startSlot: rotated[0], encoded });
	}

	cycles.sort((a, b) => compareRawSlots(a.startSlot, b.startSlot));
	return cycles.map((cycle) => cycle.encoded).join('_');
}

/**
 * Parse a serialized `mods` query value back into `currentSlot -> originSlot`.
 * Rejects malformed tokens or duplicate/conflicting slot references.
 */
export function parsePracticeKeyOriginsParam(
	raw: string | null | undefined
): PracticeKeySlotOrigins {
	const trimmed = (raw ?? '').trim();
	if (!trimmed) return {};

	const seenSlots = new Set<string>();
	const origins: Record<string, string> = {};

	for (const segment of trimmed.split('_')) {
		if (!segment) return {};
		const tokens = segment.split('-');
		if (tokens.length < 2) return {};

		const cycle: string[] = [];
		for (const token of tokens) {
			const match = /^(\d+)\.(\d+)$/.exec(token);
			if (!match) return {};
			const slot = `${Number(match[1])},${Number(match[2])}`;
			if (seenSlots.has(slot)) return {};
			seenSlots.add(slot);
			cycle.push(slot);
		}

		for (let i = 0; i < cycle.length; i++) {
			const originSlot = cycle[i];
			const currentSlot = cycle[(i + 1) % cycle.length];
			origins[currentSlot] = originSlot;
		}
	}

	return origins;
}

export function readPracticeKeyModificationsFromSearchParams(
	params: URLSearchParams
): PracticeKeyModificationsUrlState {
	const origins = parsePracticeKeyOriginsParam(params.get(PRACTICE_KEY_MODS_PARAM));
	const hasOrigins = Object.keys(origins).length > 0;
	const disabled = hasOrigins && params.get(PRACTICE_KEY_MODS_DISABLED_PARAM) === '1';
	return { origins, disabled };
}

export function writePracticeKeyModificationsParams(
	params: URLSearchParams,
	state?: PracticeKeyModificationsUrlState | null
): void {
	if (!state) return;
	const encoded = serializePracticeKeyOriginsParam(state.origins);
	if (!encoded) return;
	params.set(PRACTICE_KEY_MODS_PARAM, encoded);
	if (state.disabled) {
		params.set(PRACTICE_KEY_MODS_DISABLED_PARAM, '1');
	}
}
