<script lang="ts">
	import { untrack } from 'svelte';
	import ModalHeader from '$lib/components/ModalHeader.svelte';
	import ModalShell from '$lib/components/ModalShell.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import type { KeyboardGeometry } from '$lib/keyboardGeometry';
	import type { LayoutData } from '$lib/layout';
	import {
		PREVIEW_MAIN_ROW_KEYS,
		THUMB_ROW,
		ansiThumbDisplayColumn,
		ansiThumbOffsetCss,
		layoutMainRowMaxColumn,
		splitThumbDisplayKeys,
		thumbTargetColumns,
		type DisplayCell
	} from '$lib/layoutDisplay';
	import { typingPracticeWordsForReachability } from '$lib/layoutKeyReachability';
	import type { SegmentedOption } from '$lib/segmentedControl';
	import { isTypingPracticeLevelKey } from '$lib/typingPracticeKeyboard';
	import {
		TYPING_PRACTICE_EDITABLE_LEVELS,
		clearTypingPracticeEditableLevel,
		cloneTypingPracticeLevelMap,
		createDefaultTypingPracticeLevelMap,
		getTypingPracticeSlotLevel,
		isDefaultTypingPracticeLevelMap,
		toggleTypingPracticeSlotLevel,
		typingPracticePositionKey,
		type TypingPracticeEditableLevel,
		type TypingPracticeLevel,
		type TypingPracticeLevelMap
	} from '$lib/typingPracticeLevels';

	interface Props {
		open: boolean;
		levelMap: TypingPracticeLevelMap;
		initialLevel?: TypingPracticeEditableLevel;
		rows: DisplayCell[][];
		geometry: KeyboardGeometry;
		thumbKeysByHand?: LayoutData['thumbKeysByHand'];
		wordPool?: readonly string[];
		unreachableKeys?: ReadonlySet<string>;
		onClose: () => void;
		onSave: (levelMap: TypingPracticeLevelMap) => void;
	}

	type KeyCell = DisplayCell & { slot: string; positionKey: string };
	type OrthoSlot = {
		column: number;
		key?: KeyCell;
	};
	type AnsiThumbKey = {
		column: number;
		key: KeyCell;
	};
	type EditorRow = {
		rowNumber: number;
		keys: KeyCell[];
		leftSlots: OrthoSlot[];
		rightSlots: OrthoSlot[];
		ansiThumbKeys: AnsiThumbKey[];
		thumbs: boolean;
	};

	const EMPTY_THUMBS: LayoutData['thumbKeysByHand'] = { l: [], r: [] };
	const EMPTY_UNREACHABLE = new Set<string>();
	const EDITING_LEVEL_OPTIONS: readonly SegmentedOption<TypingPracticeEditableLevel>[] =
		TYPING_PRACTICE_EDITABLE_LEVELS.map((value) => ({
			value,
			label: `Level ${value}`
		}));

	let {
		open,
		levelMap,
		initialLevel = '1',
		rows,
		geometry,
		thumbKeysByHand = EMPTY_THUMBS,
		wordPool = [],
		unreachableKeys = EMPTY_UNREACHABLE,
		onClose,
		onSave
	}: Props = $props();

	let draft = $state<Record<string, TypingPracticeEditableLevel>>(
		createDefaultTypingPracticeLevelMap()
	);
	let editingLevel = $state<TypingPracticeEditableLevel>('1');

	$effect(() => {
		if (!open) return;
		const savedMap = levelMap;
		const nextInitialLevel = initialLevel;
		untrack(() => {
			draft = cloneTypingPracticeLevelMap(savedMap);
			editingLevel = nextInitialLevel;
		});
	});

	const orthoGeometry = $derived(geometry === 'column-stagger');

	const normalizedRows = $derived.by((): KeyCell[][] => {
		const cellsByRow: Record<number, Record<number, KeyCell>> = {};

		for (const row of rows) {
			for (const cell of row) {
				const positionKey = typingPracticePositionKey(cell.slot, cell.displayColumn);
				if (!cell.slot || !positionKey) continue;
				const [rowNumber, slotColumn] = cell.slot.split(',').map(Number);
				const column = cell.displayColumn ?? slotColumn;
				if (rowNumber >= THUMB_ROW && !cell.char) continue;
				const columns = (cellsByRow[rowNumber] ??= {});
				columns[column] = { ...cell, slot: cell.slot, positionKey };
			}
		}

		for (let rowNumber = 0; rowNumber < THUMB_ROW; rowNumber++) {
			const columns = (cellsByRow[rowNumber] ??= {});
			for (let col = 0; col < PREVIEW_MAIN_ROW_KEYS; col++) {
				if (!(col in columns)) {
					const slot = `${rowNumber},${col}`;
					columns[col] = { char: '', slot, positionKey: slot };
				}
			}
		}

		return Object.keys(cellsByRow)
			.map(Number)
			.sort((left, right) => left - right)
			.map((rowNumber) => {
				const columns = cellsByRow[rowNumber] ?? {};
				return Object.keys(columns)
					.map(Number)
					.sort((left, right) => left - right)
					.map((column) => columns[column]);
			});
	});

	const minDisplayColumn = $derived(
		Math.min(0, ...normalizedRows.flat().map((cell) => cell.displayColumn ?? 0))
	);

	const editorRows = $derived.by((): EditorRow[] => {
		const mainRowMaxColumn = Math.max(
			layoutMainRowMaxColumn({ keys: {} }),
			...normalizedRows.flat().map((cell) => cell.displayColumn ?? Number(cell.slot.split(',')[1]))
		);
		const rightSlotCount = Math.max(5, mainRowMaxColumn - 4);

		return normalizedRows.flatMap((row) => {
			if (row.length === 0) return [];
			const rowNumber = Number(row[0].slot.split(',')[0]);
			const thumbs = rowNumber >= THUMB_ROW;
			const keys = row;
			const { left: leftKeys, right: rightKeys } = thumbs
				? splitThumbDisplayKeys(row, thumbKeysByHand)
				: { left: keys, right: [] };
			const keyByColumn = thumbs
				? new Map([
						...thumbTargetColumns('left', leftKeys.length).map(
							(column, index) => [column, leftKeys[index]] as const
						),
						...thumbTargetColumns('right', rightKeys.length).map(
							(column, index) => [column, rightKeys[index]] as const
						)
					])
				: new Map(
						keys.map((key) => [key.displayColumn ?? Number(key.slot.split(',')[1]), key] as const)
					);
			const leftSlots = Array.from({ length: 5 - minDisplayColumn }, (_, index) => ({
				column: index + minDisplayColumn,
				key: keyByColumn.get(index + minDisplayColumn)
			}));
			const rightSlots = Array.from({ length: rightSlotCount }, (_, index) => {
				const column = index + 5;
				return { column, key: keyByColumn.get(column) };
			});
			const ansiThumbKeys = thumbs
				? [
						...thumbTargetColumns('left', leftKeys.length).map((column, index) => ({
							column: ansiThumbDisplayColumn(column),
							key: leftKeys[index]
						})),
						...thumbTargetColumns('right', rightKeys.length).map((column, index) => ({
							column: ansiThumbDisplayColumn(column),
							key: rightKeys[index]
						}))
					]
				: [];

			return [{ rowNumber, keys: row, leftSlots, rightSlots, ansiThumbKeys, thumbs }];
		});
	});

	const allKeys = $derived(normalizedRows.flat());
	const addedKeyCount = $derived(
		Object.values(draft).filter((assignedLevel) => assignedLevel === editingLevel).length
	);
	const cumulativeKeyCount = $derived(
		Object.values(draft).filter((assignedLevel) => Number(assignedLevel) <= Number(editingLevel))
			.length
	);
	const cumulativeEnabledCharacters = $derived(
		new Set(
			allKeys
				.filter((key) => key.char && isTypingPracticeLevelKey(key, editingLevel, draft))
				.map((key) => key.char.toLowerCase())
		)
	);
	const matchingWordCount = $derived.by(() => {
		if (wordPool.length === 0) return 0;
		const filtered = wordPool.filter((word) =>
			Array.from(word).every((character) =>
				cumulativeEnabledCharacters.has(character.toLowerCase())
			)
		);
		return typingPracticeWordsForReachability(filtered, unreachableKeys).length;
	});
	const isDefaultDraft = $derived(isDefaultTypingPracticeLevelMap(draft));

	function ansiRowOffset(row: EditorRow): string {
		const base = row.rowNumber === 1 ? 0.28 : row.rowNumber === 2 ? 0.68 : 0;
		const offset = (row.keys[0]?.displayColumn ?? 0) - minDisplayColumn;
		return `calc(var(--levels-key-size) * ${base + offset} + var(--levels-key-gap) * ${offset})`;
	}

	function ansiThumbOffset(column: number): string {
		return ansiThumbOffsetCss(column, 'var(--levels-key-size)', 'var(--levels-key-gap)');
	}

	function keyAriaLabel(key: KeyCell, slotLevel: TypingPracticeLevel): string {
		const [row, column] = key.positionKey.split(',').map(Number);
		const keyName = key.char ? key.char : `Row ${row + 1} column ${column + 1}`;
		return `${keyName}, level ${slotLevel}`;
	}

	function toggleSlot(positionKey: string) {
		draft = toggleTypingPracticeSlotLevel(draft, positionKey, editingLevel);
	}

	function clearLevel() {
		draft = clearTypingPracticeEditableLevel(draft, editingLevel);
	}

	function resetToDefault() {
		draft = createDefaultTypingPracticeLevelMap();
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		onSave(draft);
	}
</script>

{#snippet levelKeyButton(
	key: KeyCell,
	attrs: {
		ansiThumb?: boolean;
		style?: string;
	} = {}
)}
	{@const slotLevel = getTypingPracticeSlotLevel(draft, key.positionKey)}
	{@const active = slotLevel === editingLevel}
	{@const included = Number(slotLevel) < Number(editingLevel)}
	{@const later = Number(slotLevel) > Number(editingLevel) && slotLevel !== '5'}
	<button
		type="button"
		class="levels-modal-key"
		class:levels-modal-key--ansi-thumb={Boolean(attrs.ansiThumb)}
		class:levels-modal-key--active={active}
		class:levels-modal-key--included={included}
		class:levels-modal-key--later={later}
		aria-pressed={active}
		aria-label={keyAriaLabel(key, slotLevel)}
		data-level-slot={key.positionKey}
		data-assigned-level={slotLevel}
		style={attrs.style}
		onclick={() => toggleSlot(key.positionKey)}
	>
		<span class="levels-modal-key__char">{key.char}</span>
		{#if slotLevel !== '5'}
			<span class="levels-modal-key__badge" aria-hidden="true">{slotLevel}</span>
		{/if}
	</button>
{/snippet}

<ModalShell
	{open}
	{onClose}
	labelledBy="typing-practice-levels-title"
	panelClass="max-w-3xl max-h-[calc(100dvh-2rem)]"
	initialFocusSelector=".typing-practice-levels-switch [tabindex='0']"
>
	<ModalHeader titleId="typing-practice-levels-title" title="Configure typing levels" {onClose} />

	<form class="typing-practice-levels-form" onsubmit={submit}>
		<div class="typing-practice-levels-content">
			<p class="typing-practice-levels-intro">
				Select a level, then click keys to choose when they unlock. Levels are cumulative by
				physical position across all layouts; Level 5 always unlocks all remaining keys.
			</p>

			<div class="typing-practice-levels-toolbar">
				<SegmentedControl
					value={editingLevel}
					options={EDITING_LEVEL_OPTIONS}
					ariaLabel="Editing level"
					class="typing-practice-levels-switch"
					onChange={(level) => (editingLevel = level)}
				/>
				<button
					type="button"
					class="filter-reset-button typing-practice-levels-clear"
					disabled={addedKeyCount === 0}
					onclick={clearLevel}
				>
					Clear level
				</button>
			</div>

			<p class="typing-practice-levels-summary" aria-live="polite">
				{addedKeyCount}
				{addedKeyCount === 1 ? 'key' : 'keys'} in Level {editingLevel} · {cumulativeKeyCount} cumulative{#if wordPool.length > 0}
					· {matchingWordCount} of {wordPool.length} words{/if}
			</p>

			<div class="typing-practice-levels-board" data-geometry={geometry}>
				<div class="typing-practice-levels-keys">
					{#each editorRows as row (row.rowNumber)}
						{#if orthoGeometry}
							<div
								class="levels-modal-row levels-modal-row--ortho"
								class:levels-modal-row--thumbs={row.thumbs}
							>
								<div class="levels-modal-half levels-modal-half--left">
									{#each row.leftSlots as slot (slot.column)}
										{#if slot.key}
											{@render levelKeyButton(slot.key)}
										{:else}
											<span class="levels-modal-key-placeholder"></span>
										{/if}
									{/each}
								</div>
								<div class="levels-modal-half levels-modal-half--right">
									{#each row.rightSlots as slot (slot.column)}
										{#if slot.key}
											{@render levelKeyButton(slot.key)}
										{:else}
											<span class="levels-modal-key-placeholder"></span>
										{/if}
									{/each}
								</div>
							</div>
						{:else if row.thumbs}
							<div class="levels-modal-row levels-modal-row--ansi-thumbs">
								{#each row.ansiThumbKeys as thumb (thumb.key.positionKey)}
									{@render levelKeyButton(thumb.key, {
										ansiThumb: true,
										style: `left: ${ansiThumbOffset(thumb.column)};`
									})}
								{/each}
							</div>
						{:else}
							<div
								class="levels-modal-row levels-modal-row--ansi"
								style={`--levels-row-offset: ${ansiRowOffset(row)};`}
							>
								{#each row.keys as key (key.positionKey)}
									{@render levelKeyButton(key)}
								{/each}
							</div>
						{/if}
					{/each}
				</div>
			</div>

			<div class="typing-practice-levels-legend" aria-hidden="true">
				<span class="levels-legend-item">
					<span class="levels-legend-swatch levels-legend-swatch--active"></span>
					<span>Added in Level {editingLevel}</span>
				</span>
				<span class="levels-legend-item">
					<span class="levels-legend-swatch levels-legend-swatch--included"></span>
					<span>Included from earlier levels</span>
				</span>
				<span class="levels-legend-item">
					<span class="levels-legend-swatch levels-legend-swatch--later"></span>
					<span>Later / Level 5</span>
				</span>
			</div>
		</div>

		<div class="typing-practice-levels-actions">
			<button
				type="button"
				class="filter-reset-button typing-practice-levels-button typing-practice-levels-button--destructive"
				disabled={isDefaultDraft}
				onclick={resetToDefault}
			>
				Reset
			</button>
			<div class="typing-practice-levels-actions__primary">
				<button
					type="button"
					class="filter-reset-button typing-practice-levels-button"
					onclick={onClose}
				>
					Cancel
				</button>
				<button
					type="submit"
					class="filter-reset-button typing-practice-levels-button typing-practice-levels-button--primary"
				>
					Save
				</button>
			</div>
		</div>
	</form>
</ModalShell>

<style>
	.typing-practice-levels-form {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
	}

	.typing-practice-levels-content {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		gap: 1rem;
		overflow-y: auto;
		padding: 0.75rem 1.5rem 1.25rem;
	}

	.typing-practice-levels-intro {
		margin: 0;
		color: var(--text-secondary);
		font-size: 0.875rem;
		line-height: 1.45;
	}

	.typing-practice-levels-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.typing-practice-levels-toolbar :global(.typing-practice-levels-switch) {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.25rem;
		padding: 0.2rem;
		border: 1px solid var(--border);
		border-radius: 0.625rem;
		background-color: var(--bg-primary);
	}

	.typing-practice-levels-toolbar :global(.segmented-control-option) {
		min-width: 4.5rem;
		padding: 0.35rem 0.65rem;
		border: 1px solid transparent;
		border-radius: 0.45rem;
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.2;
		cursor: pointer;
	}

	.typing-practice-levels-toolbar
		:global(.segmented-control-option:hover:not(.segmented-control-option--selected)) {
		color: var(--text-primary);
	}

	.typing-practice-levels-toolbar :global(.segmented-control-option--selected) {
		border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
		background-color: color-mix(in srgb, var(--accent) 14%, var(--bg-primary));
		color: var(--accent);
		font-weight: 600;
	}

	.typing-practice-levels-toolbar :global(.segmented-control-option:focus-visible) {
		outline: none;
		box-shadow: 0 0 0 2px var(--accent);
	}

	.typing-practice-levels-clear {
		padding: 0.35rem 0.75rem;
		border-radius: 0.5rem;
		font-size: 0.8125rem;
	}

	.typing-practice-levels-clear:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.typing-practice-levels-summary {
		margin: 0;
		color: var(--text-secondary);
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
	}

	.typing-practice-levels-board {
		--levels-key-size: clamp(2.15rem, 5.2vw, 3rem);
		--levels-key-gap: clamp(0.25rem, 0.7vw, 0.4rem);
		width: 100%;
		overflow-x: auto;
		padding-block: 0.25rem 0.35rem;
	}

	.typing-practice-levels-keys {
		width: max-content;
		margin-inline: auto;
	}

	.levels-modal-row,
	.levels-modal-half {
		display: flex;
		gap: var(--levels-key-gap);
	}

	.levels-modal-row + .levels-modal-row {
		margin-top: var(--levels-key-gap);
	}

	.levels-modal-row--ortho {
		justify-content: center;
		gap: calc(var(--levels-key-size) * 0.48);
	}

	.levels-modal-row--thumbs {
		margin-top: calc(var(--levels-key-gap) * 1.6);
	}

	.levels-modal-row--thumbs .levels-modal-half--left {
		justify-content: flex-end;
		min-width: calc(var(--levels-key-size) * 5 + var(--levels-key-gap) * 4);
	}

	.levels-modal-row--thumbs .levels-modal-half--right {
		justify-content: flex-start;
		min-width: calc(var(--levels-key-size) * 5 + var(--levels-key-gap) * 4);
	}

	.levels-modal-row--ansi {
		padding-left: var(--levels-row-offset);
	}

	.levels-modal-row--ansi-thumbs {
		position: relative;
		width: 100%;
		height: var(--levels-key-size);
	}

	.levels-modal-key,
	.levels-modal-key-placeholder {
		width: var(--levels-key-size);
		height: var(--levels-key-size);
		flex: 0 0 var(--levels-key-size);
	}

	.levels-modal-key {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--border) 82%, var(--text-secondary));
		border-radius: 0.5rem;
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--bg-primary) 84%, white) 0%,
			var(--bg-primary) 100%
		);
		color: var(--text-primary);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, white 16%, transparent),
			0 2px 0 color-mix(in srgb, var(--border) 88%, black),
			0 0.2rem 0.35rem color-mix(in srgb, black 10%, transparent);
		font-family: var(--font-mono);
		font-size: clamp(0.9rem, 2vw, 1.1rem);
		font-weight: 600;
		line-height: 1;
		cursor: pointer;
		transition:
			border-color 120ms ease,
			background 120ms ease,
			transform 80ms ease;
	}

	.levels-modal-key:hover {
		border-color: var(--accent);
	}

	.levels-modal-key:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.levels-modal-key--ansi-thumb {
		position: absolute;
		top: 0;
	}

	.levels-modal-key--active {
		border-color: var(--accent);
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--accent) 28%, var(--bg-primary)) 0%,
			color-mix(in srgb, var(--accent) 16%, var(--bg-primary)) 100%
		);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, white 22%, transparent),
			0 2px 0 color-mix(in srgb, var(--accent) 62%, black),
			0 0 0.35rem color-mix(in srgb, var(--accent) 22%, transparent);
	}

	.levels-modal-key--included {
		border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
		background: color-mix(in srgb, var(--accent) 8%, var(--bg-primary));
		color: var(--text-secondary);
	}

	.levels-modal-key--later {
		color: var(--text-secondary);
	}

	.levels-modal-key__badge {
		position: absolute;
		top: 0.16rem;
		right: 0.22rem;
		font-family: var(--font-sans);
		font-size: 0.625rem;
		font-weight: 700;
		line-height: 1;
		color: var(--text-caption);
	}

	.levels-modal-key--active .levels-modal-key__badge {
		color: var(--accent);
	}

	.typing-practice-levels-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		color: var(--text-secondary);
		font-size: 0.75rem;
	}

	.levels-legend-item {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
	}

	.levels-legend-swatch {
		display: inline-block;
		width: 0.875rem;
		height: 0.875rem;
		border-radius: 0.25rem;
		border: 1px solid var(--border);
		background: var(--bg-primary);
	}

	.levels-legend-swatch--active {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 22%, var(--bg-primary));
	}

	.levels-legend-swatch--included {
		border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
		background: color-mix(in srgb, var(--accent) 8%, var(--bg-primary));
	}

	.typing-practice-levels-actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.5rem 1.5rem 1.25rem;
	}

	.typing-practice-levels-actions__primary {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.typing-practice-levels-button {
		min-width: 5rem;
		padding: 0.5rem 0.875rem;
		border-radius: 0.75rem;
		font-size: 0.875rem;
	}

	.typing-practice-levels-button--primary {
		border-color: var(--accent);
		background-color: color-mix(in srgb, var(--accent) 18%, var(--bg-primary));
		color: var(--text-primary);
	}

	.typing-practice-levels-button--primary:hover:not(:disabled) {
		border-color: var(--accent);
		background-color: color-mix(in srgb, var(--accent) 28%, var(--bg-primary));
		color: var(--accent);
	}

	.typing-practice-levels-button--destructive {
		border-color: color-mix(in srgb, var(--keyboard-input-reset-destructive) 60%, var(--border));
		background-color: color-mix(
			in srgb,
			var(--keyboard-input-reset-destructive) 8%,
			var(--bg-primary)
		);
		color: var(--keyboard-input-reset-destructive);
	}

	.typing-practice-levels-button--destructive:hover:not(:disabled) {
		border-color: var(--keyboard-input-reset-destructive);
		background-color: color-mix(
			in srgb,
			var(--keyboard-input-reset-destructive) 16%,
			var(--bg-primary)
		);
		color: var(--keyboard-input-reset-destructive);
	}

	.typing-practice-levels-button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
</style>
