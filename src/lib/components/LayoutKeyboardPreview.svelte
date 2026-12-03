<script lang="ts">
	import type { TypingPracticeLevel } from '$lib/typingPracticeKeyboard';
	import { tick } from 'svelte';
	import { fingerForSlot, FINGER_LABELS } from '$lib/fingerAssignments';
	import LayoutInputFeatureIcon from '$lib/components/LayoutInputFeatureIcon.svelte';
	import type { LayoutData } from '$lib/layout';
	import type { KeyboardGeometry } from '$lib/keyboardGeometry';
	import {
		ansiThumbDisplayColumn,
		ansiThumbOffsetCss,
		layoutMainRowMaxColumn,
		splitThumbDisplayKeys,
		thumbTargetColumns,
		type DisplayCell
	} from '$lib/layoutDisplay';
	import {
		isSpecialTriggerFeedback,
		type LayoutKeyboardFeedback,
		type LayoutKeyboardKeyFeedback,
		type LayoutKeyboardSwapPath
	} from '$lib/layoutKeyboardFeedback';
	import { isLayoutThumbKey, unreachableLayoutKeyTitle } from '$lib/layoutKeyReachability';
	import {
		EMPTY_KEYBOARD_SWAP_PATH_LAYER,
		measureKeyboardSwapPaths,
		type KeyboardSwapPathLayer
	} from '$lib/layoutKeyboardSwapPathLayer';
	import { isTypingPracticeHomeKey, isTypingPracticeLevelKey } from '$lib/typingPracticeKeyboard';
	import {
		DEFAULT_TYPING_PRACTICE_LEVEL_MAP,
		type TypingPracticeLevelMap
	} from '$lib/typingPracticeLevels';

	const EMPTY_FEEDBACK: LayoutKeyboardFeedback = new Map();

	interface Props {
		layout: LayoutData;
		geometry: KeyboardGeometry;
		rows: DisplayCell[][];
		feedback?: LayoutKeyboardFeedback;
		swapPaths?: readonly LayoutKeyboardSwapPath[];
		highlightedKeys?: readonly string[];
		/** Practiced-layout characters with no physical mapping from the input keyboard. */
		unreachableKeys?: readonly string[];
		highlightHomeKeys?: boolean;
		typingPracticeLevel?: TypingPracticeLevel;
		typingPracticeLevelMap?: TypingPracticeLevelMap;
		showFingerAssignments?: boolean;
		horizontalAlignment?: 'start' | 'center';
		/** Opens input-layout topology settings when clicking a crossed-out ISO/ANSI mismatch key. */
		onConfigureTopologyMismatch?: () => void;
		/** Enables dragging keycaps between slots to swap or move keys in practice mode. */
		onSwapKeys?: (fromSlot: string, toSlot: string) => void;
		/** Slots currently holding a different key than the base layout. */
		modifiedSlots?: ReadonlySet<string>;
		/** Slots highlighted from hovering or focusing an item in the Modifications list. */
		highlightedSlots?: ReadonlySet<string>;
		anglemodActive?: boolean;
		anglemodSlots?: readonly string[];
	}

	type PreviewKey = DisplayCell & { slot: string };
	type PreviewSlot = {
		column: number;
		key?: PreviewKey;
		emptySlot?: string;
	};
	type PendingKeyDrag = {
		slot: string;
		char: string;
		pointerId: number;
		startX: number;
		startY: number;
	};
	type ActiveKeyDrag = {
		slot: string;
		char: string;
		pointerId: number;
		clientX: number;
		clientY: number;
	};
	const DRAG_THRESHOLD_PX = 5;
	const EMPTY_MODIFIED_SLOTS: ReadonlySet<string> = new Set();
	type PreviewThumbKey = {
		column: number;
		key: PreviewKey;
	};
	type PreviewRow = {
		rowNumber: number;
		keys: PreviewKey[];
		leftKeys: PreviewKey[];
		rightKeys: PreviewKey[];
		leftSlots: PreviewSlot[];
		rightSlots: PreviewSlot[];
		ansiThumbKeys: PreviewThumbKey[];
		thumbs: boolean;
	};
	const {
		layout,
		geometry,
		rows,
		feedback = EMPTY_FEEDBACK,
		swapPaths = [],
		highlightedKeys = [],
		unreachableKeys = [],
		highlightHomeKeys = false,
		typingPracticeLevel = '5',
		typingPracticeLevelMap = DEFAULT_TYPING_PRACTICE_LEVEL_MAP,
		showFingerAssignments = false,
		horizontalAlignment = 'center',
		onConfigureTopologyMismatch,
		onSwapKeys,
		modifiedSlots = EMPTY_MODIFIED_SLOTS,
		highlightedSlots = EMPTY_MODIFIED_SLOTS,
		anglemodActive = false,
		anglemodSlots = []
	}: Props = $props();
	let keysElement: HTMLDivElement | null = $state(null);
	let swapPathLayer = $state<KeyboardSwapPathLayer>(EMPTY_KEYBOARD_SWAP_PATH_LAYER);
	let pendingDrag = $state<PendingKeyDrag | null>(null);
	let activeDrag = $state<ActiveKeyDrag | null>(null);
	let dropTargetSlot = $state<string | null>(null);
	let suppressNextClick = false;
	const ANGLEMOD_ARC_DURATION_MS = 580;
	const ANGLEMOD_SLIDE_DURATION_MS = 500;
	let previousAnglemodActive: boolean | undefined = undefined;
	let anglemodAnimationGeneration = 0;
	let anglemodOverflowElement: HTMLElement | null = null;
	let runningAnglemodAnimations: { animation: Animation; element?: HTMLElement }[] = [];
	const orthoGeometry = $derived(geometry === 'column-stagger');
	const highlightedKeySet = $derived(new Set(highlightedKeys.map((key) => key.toLowerCase())));
	const unreachableKeySet = $derived(new Set(unreachableKeys.map((key) => key.toLowerCase())));
	const minDisplayColumn = $derived(
		Math.min(0, ...rows.flat().map((cell) => cell.displayColumn ?? 0))
	);
	const previewRows = $derived.by((): PreviewRow[] => {
		const mainRowMaxColumn = rows.some((row) =>
			row.some((cell) => cell.displayColumn !== undefined)
		)
			? Math.max(9, ...rows.flat().map((cell) => cell.displayColumn ?? 0))
			: layoutMainRowMaxColumn(layout);
		const rightSlotCount = Math.max(5, mainRowMaxColumn - 4);

		return rows.flatMap((row) => {
			const slottedCells = row.filter((cell): cell is PreviewKey => cell.slot !== null);
			if (slottedCells.length === 0) return [];

			const rowNumber = Number(slottedCells[0].slot.split(',')[0]);
			const keys = orthoGeometry ? slottedCells.filter((cell) => Boolean(cell.char)) : slottedCells;
			const thumbs = rowNumber >= 3;
			const { left: leftKeys, right: rightKeys } = thumbs
				? splitThumbDisplayKeys(keys, layout.thumbKeysByHand)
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
			const emptySlotByColumn = thumbs
				? new Map<number, string>()
				: new Map(
						slottedCells
							.filter((cell) => !cell.char)
							.map(
								(cell) =>
									[cell.displayColumn ?? Number(cell.slot.split(',')[1]), cell.slot] as const
							)
					);
			const leftSlots = Array.from({ length: 5 - minDisplayColumn }, (_, index) => {
				const column = index + minDisplayColumn;
				return {
					column,
					key: keyByColumn.get(column),
					emptySlot: emptySlotByColumn.get(column)
				};
			});
			const rightSlots = Array.from({ length: rightSlotCount }, (_, index) => {
				const column = index + 5;
				return {
					column,
					key: keyByColumn.get(column),
					emptySlot: emptySlotByColumn.get(column)
				};
			});
			const ansiThumbKeys = [
				...thumbTargetColumns('left', leftKeys.length).map((column, index) => ({
					column: ansiThumbDisplayColumn(column),
					key: leftKeys[index]
				})),
				...thumbTargetColumns('right', rightKeys.length).map((column, index) => ({
					column: ansiThumbDisplayColumn(column),
					key: rightKeys[index]
				}))
			];

			return [
				{ rowNumber, keys, leftKeys, rightKeys, leftSlots, rightSlots, ansiThumbKeys, thumbs }
			];
		});
	});

	function ansiRowOffset(row: PreviewRow): string {
		const base = row.rowNumber === 1 ? 0.28 : row.rowNumber === 2 ? 0.68 : 0;
		const offset = (row.keys[0]?.displayColumn ?? 0) - minDisplayColumn;
		return `calc(var(--preview-key-size) * ${base + offset} + var(--preview-key-gap) * ${offset})`;
	}

	function ansiThumbOffset(column: number): string {
		return ansiThumbOffsetCss(column, 'var(--preview-key-size)', 'var(--preview-key-gap)');
	}

	function isHighlightedKey(key: string): boolean {
		return highlightedKeySet.has(key.toLowerCase());
	}

	function isUnreachableKey(key: string): boolean {
		return unreachableKeySet.has(key.toLowerCase());
	}

	function isTopologyMismatchKey(
		key: PreviewKey,
		assigned: boolean,
		unreachable: boolean
	): boolean {
		return Boolean(onConfigureTopologyMismatch && assigned && unreachable && key.unavailableReason);
	}

	function resolveDropTarget(clientX: number, clientY: number, sourceSlot: string): string | null {
		if (typeof document === 'undefined' || !keysElement) return null;
		const hit = document.elementFromPoint(clientX, clientY);
		const target = hit?.closest<HTMLElement>('[data-drop-slot]');
		if (!target || !keysElement.contains(target)) return null;
		const slot = target.dataset.dropSlot ?? null;
		return slot && slot !== sourceSlot ? slot : null;
	}

	function clearDragState() {
		pendingDrag = null;
		activeDrag = null;
		dropTargetSlot = null;
	}

	function handleKeyPointerDown(event: PointerEvent, key: PreviewKey) {
		if (!onSwapKeys || event.button !== 0 || event.isPrimary === false) return;
		pendingDrag = {
			slot: key.slot,
			char: key.char,
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY
		};
	}

	$effect(() => {
		if (!pendingDrag && !activeDrag) return;
		if (!onSwapKeys) {
			clearDragState();
			return;
		}

		const handlePointerMove = (event: PointerEvent) => {
			if (activeDrag) {
				if (event.pointerId !== activeDrag.pointerId) return;
				activeDrag = {
					...activeDrag,
					clientX: event.clientX,
					clientY: event.clientY
				};
				dropTargetSlot = resolveDropTarget(event.clientX, event.clientY, activeDrag.slot);
				return;
			}
			if (!pendingDrag || event.pointerId !== pendingDrag.pointerId) return;
			const distance = Math.hypot(
				event.clientX - pendingDrag.startX,
				event.clientY - pendingDrag.startY
			);
			if (distance < DRAG_THRESHOLD_PX) return;
			activeDrag = {
				slot: pendingDrag.slot,
				char: pendingDrag.char,
				pointerId: pendingDrag.pointerId,
				clientX: event.clientX,
				clientY: event.clientY
			};
			pendingDrag = null;
			dropTargetSlot = resolveDropTarget(event.clientX, event.clientY, activeDrag.slot);
		};

		const finishDrag = (event: PointerEvent, commit: boolean) => {
			if (activeDrag) {
				if (event.pointerId !== activeDrag.pointerId) return;
				const sourceSlot = activeDrag.slot;
				const resolvedTarget = commit
					? (resolveDropTarget(event.clientX, event.clientY, sourceSlot) ?? dropTargetSlot)
					: null;
				suppressNextClick = true;
				window.setTimeout(() => {
					suppressNextClick = false;
				}, 0);
				clearDragState();
				if (commit && resolvedTarget) {
					onSwapKeys(sourceSlot, resolvedTarget);
				}
				return;
			}
			if (pendingDrag && event.pointerId === pendingDrag.pointerId) {
				pendingDrag = null;
			}
		};

		const handlePointerUp = (event: PointerEvent) => finishDrag(event, true);
		const handlePointerCancel = (event: PointerEvent) => finishDrag(event, false);
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			if (activeDrag) {
				event.preventDefault();
				event.stopPropagation();
			}
			clearDragState();
		};

		window.addEventListener('pointermove', handlePointerMove);
		window.addEventListener('pointerup', handlePointerUp);
		window.addEventListener('pointercancel', handlePointerCancel);
		window.addEventListener('keydown', handleKeyDown, true);

		return () => {
			window.removeEventListener('pointermove', handlePointerMove);
			window.removeEventListener('pointerup', handlePointerUp);
			window.removeEventListener('pointercancel', handlePointerCancel);
			window.removeEventListener('keydown', handleKeyDown, true);
		};
	});

	const hasInteractiveTopologyKey = $derived(
		Boolean(onConfigureTopologyMismatch) &&
			previewRows.some((row) =>
				row.keys.some((key) => {
					const assigned =
						Boolean(key.char) &&
						isTypingPracticeLevelKey(key, typingPracticeLevel, typingPracticeLevelMap);
					return isTopologyMismatchKey(key, assigned, assigned && isUnreachableKey(key.char));
				})
			)
	);

	function keyTitle(
		key: PreviewKey,
		keyFeedback: LayoutKeyboardKeyFeedback | undefined,
		topologyActionable = false
	): string | undefined {
		if (isUnreachableKey(key.char)) {
			if (key.unavailableReason) {
				const base = `${key.unavailableReason} Words with this key are excluded from random lessons.`;
				return topologyActionable ? `${base} Click to configure Input layout.` : base;
			}
			return unreachableLayoutKeyTitle({ isThumb: isLayoutThumbKey(layout, key.char) });
		}
		if (keyFeedback?.value) return `${key.char} emits ${keyFeedback.value}`;
		return undefined;
	}

	$effect(() => {
		const container = keysElement;
		const paths = swapPaths;
		void rows;
		if (!container || paths.length === 0) {
			swapPathLayer = EMPTY_KEYBOARD_SWAP_PATH_LAYER;
			return;
		}

		let disposed = false;
		let updateFrame: number | null = null;
		const update = () => {
			if (!disposed) swapPathLayer = measureKeyboardSwapPaths(container, paths);
		};
		const scheduleUpdate = () => {
			if (disposed || updateFrame !== null) return;
			updateFrame = window.requestAnimationFrame(() => {
				updateFrame = null;
				update();
			});
		};
		void tick().then(scheduleUpdate);
		const resizeObserver = new ResizeObserver(scheduleUpdate);
		resizeObserver.observe(container);
		window.addEventListener('resize', scheduleUpdate);

		return () => {
			disposed = true;
			if (updateFrame !== null) window.cancelAnimationFrame(updateFrame);
			resizeObserver.disconnect();
			window.removeEventListener('resize', scheduleUpdate);
		};
	});

	function cancelAnglemodAnimations() {
		anglemodAnimationGeneration += 1;
		for (const entry of runningAnglemodAnimations) {
			entry.animation.cancel();
			if (entry.element) entry.element.style.zIndex = '';
		}
		runningAnglemodAnimations = [];
		if (anglemodOverflowElement) {
			anglemodOverflowElement.style.overflow = '';
			anglemodOverflowElement = null;
		}
	}

	function playAnglemodArcAnimation(
		arcElement: HTMLElement,
		sourceRect: DOMRect,
		targetRect: DOMRect,
		direction: 'over' | 'under',
		generation: number,
		onSettled: () => void
	) {
		const dx = sourceRect.left - targetRect.left;
		const dy = sourceRect.top - targetRect.top;
		const liftY = Math.round(targetRect.height * 0.85);
		const sign = direction === 'over' ? -1 : 1;
		const peakScale = direction === 'over' ? 1.08 : 0.96;
		const settleScale = direction === 'over' ? 1.03 : 0.98;
		arcElement.style.zIndex = direction === 'over' ? '5' : '1';
		const animation = arcElement.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(1)`, offset: 0 },
				{
					transform: `translate(${dx * 0.72}px, ${dy + sign * liftY}px) scale(${peakScale})`,
					offset: 0.25
				},
				{
					transform: `translate(${dx * 0.36}px, ${dy + sign * liftY * 1.12}px) scale(${peakScale})`,
					offset: 0.55
				},
				{
					transform: `translate(${dx * 0.08}px, ${dy + sign * liftY * 0.45}px) scale(${settleScale})`,
					offset: 0.82
				},
				{ transform: 'translate(0px, 0px) scale(1)', offset: 1 }
			],
			{ duration: ANGLEMOD_ARC_DURATION_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		);
		let finished = false;
		const finish = () => {
			if (finished) return;
			finished = true;
			if (generation !== anglemodAnimationGeneration) return;
			arcElement.style.zIndex = '';
			onSettled();
		};
		animation.onfinish = finish;
		animation.oncancel = finish;
		runningAnglemodAnimations.push({ animation, element: arcElement });
	}

	function playAnglemodSlideAnimation(
		slideElement: HTMLElement,
		sourceRect: DOMRect,
		targetRect: DOMRect,
		zIndex: string,
		generation: number,
		onSettled: () => void
	) {
		const dx = sourceRect.left - targetRect.left;
		const dy = sourceRect.top - targetRect.top;
		if (zIndex) slideElement.style.zIndex = zIndex;
		const animation = slideElement.animate(
			[{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }],
			{ duration: ANGLEMOD_SLIDE_DURATION_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		);
		let finished = false;
		const finish = () => {
			if (finished) return;
			finished = true;
			if (generation !== anglemodAnimationGeneration) return;
			slideElement.style.zIndex = '';
			onSettled();
		};
		animation.onfinish = finish;
		animation.oncancel = finish;
		runningAnglemodAnimations.push({
			animation,
			element: zIndex ? slideElement : undefined
		});
	}

	$effect(() => {
		const activated = anglemodActive;
		const slots = anglemodSlots;
		const container = keysElement;
		if (previousAnglemodActive === undefined) {
			previousAnglemodActive = activated;
			return;
		}
		if (previousAnglemodActive === activated) return;
		previousAnglemodActive = activated;

		if (slots.length < 5 || !container || typeof window === 'undefined') {
			return;
		}

		let disposed = false;
		void tick().then(() => {
			if (disposed) return;
			cancelAnglemodAnimations();
			const generation = anglemodAnimationGeneration;
			const elements = slots
				.slice(0, 5)
				.map((slot) => container.querySelector<HTMLElement>(`[data-key-slot="${slot}"]`));
			if (elements.some((element) => !element || typeof element.animate !== 'function')) {
				return;
			}
			const resolvedElements = elements as HTMLElement[];
			const rects = resolvedElements.map((element) => element.getBoundingClientRect());
			let remaining = 5;
			const onSettled = () => {
				if (generation !== anglemodAnimationGeneration) return;
				remaining -= 1;
				if (remaining <= 0 && anglemodOverflowElement) {
					anglemodOverflowElement.style.overflow = '';
					anglemodOverflowElement = null;
				}
			};
			if (!activated) {
				const previewContainer = container.closest<HTMLElement>('.keyboard-preview');
				if (previewContainer && previewContainer.scrollWidth <= previewContainer.clientWidth + 1) {
					previewContainer.style.overflow = 'visible';
					anglemodOverflowElement = previewContainer;
				}
			}
			if (activated) {
				for (let i = 0; i < 4; i++) {
					playAnglemodSlideAnimation(
						resolvedElements[i],
						rects[i + 1],
						rects[i],
						'',
						generation,
						onSettled
					);
				}
				playAnglemodArcAnimation(
					resolvedElements[4],
					rects[0],
					rects[4],
					'over',
					generation,
					onSettled
				);
			} else {
				for (let i = 1; i < 5; i++) {
					playAnglemodSlideAnimation(
						resolvedElements[i],
						rects[i - 1],
						rects[i],
						'2',
						generation,
						onSettled
					);
				}
				playAnglemodArcAnimation(
					resolvedElements[0],
					rects[4],
					rects[0],
					'under',
					generation,
					onSettled
				);
			}
		});

		return () => {
			disposed = true;
			cancelAnglemodAnimations();
		};
	});
</script>

{#snippet keyContent(key: PreviewKey, keyFeedback: LayoutKeyboardKeyFeedback | undefined)}
	{#if isSpecialTriggerFeedback(keyFeedback?.kind) && !keyFeedback.value}
		<span class="keyboard-preview__magic-icon">
			<LayoutInputFeatureIcon feature={keyFeedback.kind} />
		</span>
	{:else}
		{keyFeedback?.value ?? key.char}
	{/if}
{/snippet}

{#snippet previewKey(
	key: PreviewKey,
	attrs: {
		column?: number;
		ansiThumb?: boolean;
		style?: string;
	} = {}
)}
	{@const assigned =
		Boolean(key.char) && isTypingPracticeLevelKey(key, typingPracticeLevel, typingPracticeLevelMap)}
	{@const keyFeedback = assigned ? feedback.get(key.char) : undefined}
	{@const unreachable = assigned && isUnreachableKey(key.char)}
	{@const topologyActionable = isTopologyMismatchKey(key, assigned, unreachable)}
	{@const draggable = Boolean(onSwapKeys) && assigned}
	{@const dropTargetEnabled = Boolean(onSwapKeys) && (typingPracticeLevel === '5' || assigned)}
	{@const dragging = activeDrag?.slot === key.slot}
	{@const dropTarget = dropTargetSlot === key.slot}
	{@const modified = assigned && modifiedSlots.has(key.slot)}
	{@const slotHighlighted = highlightedSlots.has(key.slot)}
	{@const keyTitleText = assigned
		? [
				keyTitle(key, keyFeedback, topologyActionable),
				showFingerAssignments && fingerForSlot(layout, key.slot)
					? FINGER_LABELS[fingerForSlot(layout, key.slot)!]
					: ''
			]
				.filter(Boolean)
				.join(' · ') || undefined
		: undefined}
	{@const keyStyle = `${attrs.style ?? ''};${showFingerAssignments && fingerForSlot(layout, key.slot) ? `--assigned-finger-color: var(--finger-${fingerForSlot(layout, key.slot)});` : ''}`}
	{#if topologyActionable}
		<button
			type="button"
			class="keyboard-preview__key keyboard-preview__key--actionable"
			class:keyboard-preview__key--ansi-thumb={Boolean(attrs.ansiThumb)}
			class:keyboard-preview__key--chiral={keyFeedback?.kind === 'chiral'}
			class:keyboard-preview__key--magic={keyFeedback?.kind === 'magic'}
			class:keyboard-preview__key--repeat={keyFeedback?.kind === 'repeat'}
			class:keyboard-preview__key--active={Boolean(keyFeedback?.active)}
			class:keyboard-preview__key--home={highlightHomeKeys && isTypingPracticeHomeKey(key)}
			class:keyboard-preview__key--next={assigned && isHighlightedKey(key.char)}
			class:keyboard-preview__key--unreachable={unreachable}
			class:keyboard-preview__key--draggable={draggable}
			class:keyboard-preview__key--dragging={dragging}
			class:keyboard-preview__key--drop-target={dropTarget}
			class:keyboard-preview__key--modified={modified}
			class:keyboard-preview__key--highlighted-slot={slotHighlighted}
			aria-haspopup="dialog"
			aria-label={`Configure input layout for unavailable key ${key.char}`}
			data-key-char={key.char}
			data-key-slot={key.slot}
			data-drop-slot={dropTargetEnabled ? key.slot : undefined}
			data-key-modified={modified ? 'true' : undefined}
			data-key-mod-highlighted={slotHighlighted ? 'true' : undefined}
			data-key-column={attrs.column}
			data-thumb-column={attrs.ansiThumb ? attrs.column : undefined}
			data-key-feedback={keyFeedback?.kind}
			data-key-feedback-active={keyFeedback?.active ? 'true' : undefined}
			data-key-home={highlightHomeKeys && isTypingPracticeHomeKey(key) ? 'true' : undefined}
			data-key-next={assigned && isHighlightedKey(key.char) ? 'true' : undefined}
			data-key-unreachable="true"
			title={keyTitleText}
			style={keyStyle}
			data-assigned-finger={showFingerAssignments ? fingerForSlot(layout, key.slot) : undefined}
			onpointerdown={draggable ? (event) => handleKeyPointerDown(event, key) : undefined}
			onclick={() => {
				if (suppressNextClick) {
					suppressNextClick = false;
					return;
				}
				onConfigureTopologyMismatch?.();
			}}
		>
			{@render keyContent(key, keyFeedback)}
		</button>
	{:else}
		<span
			class="keyboard-preview__key"
			class:keyboard-preview__key--ansi-thumb={Boolean(attrs.ansiThumb)}
			class:keyboard-preview__key--chiral={keyFeedback?.kind === 'chiral'}
			class:keyboard-preview__key--magic={keyFeedback?.kind === 'magic'}
			class:keyboard-preview__key--repeat={keyFeedback?.kind === 'repeat'}
			class:keyboard-preview__key--active={Boolean(keyFeedback?.active)}
			class:keyboard-preview__key--home={highlightHomeKeys && isTypingPracticeHomeKey(key)}
			class:keyboard-preview__key--next={assigned && isHighlightedKey(key.char)}
			class:keyboard-preview__key--unreachable={unreachable}
			class:keyboard-preview__key--draggable={draggable}
			class:keyboard-preview__key--dragging={dragging}
			class:keyboard-preview__key--drop-target={dropTarget}
			class:keyboard-preview__key--modified={modified}
			class:keyboard-preview__key--highlighted-slot={slotHighlighted}
			aria-hidden={hasInteractiveTopologyKey ? 'true' : undefined}
			data-key-char={assigned ? key.char : undefined}
			data-key-slot={key.slot}
			data-drop-slot={dropTargetEnabled ? key.slot : undefined}
			data-key-modified={modified ? 'true' : undefined}
			data-key-mod-highlighted={slotHighlighted ? 'true' : undefined}
			data-key-column={attrs.column}
			data-thumb-column={attrs.ansiThumb ? attrs.column : undefined}
			data-key-feedback={keyFeedback?.kind}
			data-key-feedback-active={keyFeedback?.active ? 'true' : undefined}
			data-key-home={highlightHomeKeys && isTypingPracticeHomeKey(key) ? 'true' : undefined}
			data-key-next={assigned && isHighlightedKey(key.char) ? 'true' : undefined}
			data-key-unreachable={unreachable ? 'true' : undefined}
			title={keyTitleText}
			style={keyStyle}
			data-assigned-finger={showFingerAssignments && assigned
				? fingerForSlot(layout, key.slot)
				: undefined}
			onpointerdown={draggable ? (event) => handleKeyPointerDown(event, key) : undefined}
		>
			{#if assigned}{@render keyContent(key, keyFeedback)}{/if}
		</span>
	{/if}
{/snippet}

<div
	class="keyboard-preview"
	role={hasInteractiveTopologyKey ? 'group' : 'img'}
	aria-label={`${layout.name} keyboard preview${
		showFingerAssignments
			? '. Finger assignments: ' +
				rows
					.flat()
					.filter(
						(key) =>
							key.char &&
							key.slot &&
							isTypingPracticeLevelKey(key, typingPracticeLevel, typingPracticeLevelMap) &&
							fingerForSlot(layout, key.slot)
					)
					.map((key) => `${key.char}: ${FINGER_LABELS[fingerForSlot(layout, key.slot!)!]}`)
					.join(', ')
			: ''
	}`}
	data-geometry={geometry}
>
	<div class="keyboard-preview__board" aria-hidden={hasInteractiveTopologyKey ? undefined : 'true'}>
		<div
			class="keyboard-preview__keys"
			class:keyboard-preview__keys--start={horizontalAlignment === 'start'}
			bind:this={keysElement}
		>
			{#if swapPathLayer.paths.length > 0}
				<svg
					class="keyboard-preview__swap-paths"
					viewBox={`0 0 ${swapPathLayer.width} ${swapPathLayer.height}`}
					preserveAspectRatio="none"
					aria-hidden="true"
				>
					{#each swapPathLayer.paths as path (path.id)}
						<line
							class="keyboard-preview__swap-path"
							data-swap-path={path.id}
							x1={path.x1}
							y1={path.y1}
							x2={path.x2}
							y2={path.y2}
						/>
					{/each}
				</svg>
			{/if}
			{#each previewRows as row (row.rowNumber)}
				{#if orthoGeometry}
					<div
						class="keyboard-preview__row keyboard-preview__row--ortho"
						class:keyboard-preview__row--thumbs={row.thumbs}
						data-keyboard-row={row.rowNumber}
					>
						<div class="keyboard-preview__half keyboard-preview__half--left">
							{#each row.leftSlots as slot (slot.column)}
								{#if slot.key}
									{@render previewKey(slot.key, { column: slot.column })}
								{:else}
									{@const placeholderDropSlot =
										!row.thumbs && onSwapKeys && typingPracticeLevel === '5'
											? slot.emptySlot
											: undefined}
									{@const placeholderHighlighted = Boolean(
										slot.emptySlot && highlightedSlots.has(slot.emptySlot)
									)}
									<span
										class="keyboard-preview__key-placeholder"
										class:keyboard-preview__key-placeholder--drop-ready={Boolean(
											activeDrag && placeholderDropSlot
										)}
										class:keyboard-preview__key-placeholder--drop-target={Boolean(
											placeholderDropSlot && dropTargetSlot === placeholderDropSlot
										)}
										class:keyboard-preview__key-placeholder--highlighted-slot={placeholderHighlighted}
										data-key-column={slot.column}
										data-drop-slot={placeholderDropSlot}
										data-key-mod-highlighted={placeholderHighlighted ? 'true' : undefined}
									></span>
								{/if}
							{/each}
						</div>
						<div class="keyboard-preview__half keyboard-preview__half--right">
							{#each row.rightSlots as slot (slot.column)}
								{#if slot.key}
									{@render previewKey(slot.key, { column: slot.column })}
								{:else}
									{@const placeholderDropSlot =
										!row.thumbs && onSwapKeys && typingPracticeLevel === '5'
											? slot.emptySlot
											: undefined}
									{@const placeholderHighlighted = Boolean(
										slot.emptySlot && highlightedSlots.has(slot.emptySlot)
									)}
									<span
										class="keyboard-preview__key-placeholder"
										class:keyboard-preview__key-placeholder--drop-ready={Boolean(
											activeDrag && placeholderDropSlot
										)}
										class:keyboard-preview__key-placeholder--drop-target={Boolean(
											placeholderDropSlot && dropTargetSlot === placeholderDropSlot
										)}
										class:keyboard-preview__key-placeholder--highlighted-slot={placeholderHighlighted}
										data-key-column={slot.column}
										data-drop-slot={placeholderDropSlot}
										data-key-mod-highlighted={placeholderHighlighted ? 'true' : undefined}
									></span>
								{/if}
							{/each}
						</div>
					</div>
				{:else if row.thumbs}
					<div
						class="keyboard-preview__row keyboard-preview__row--ansi-thumbs"
						data-keyboard-row={row.rowNumber}
					>
						{#each row.ansiThumbKeys as thumb (thumb.key.slot)}
							{@render previewKey(thumb.key, {
								ansiThumb: true,
								column: thumb.column,
								style: `left: ${ansiThumbOffset(thumb.column)};`
							})}
						{/each}
					</div>
				{:else}
					<div
						class="keyboard-preview__row keyboard-preview__row--ansi"
						data-keyboard-row={row.rowNumber}
						style={`--preview-row-offset: ${ansiRowOffset(row)};`}
					>
						{#each row.keys as key (key.slot)}
							{@render previewKey(key)}
						{/each}
					</div>
				{/if}
			{/each}
		</div>
	</div>
	{#if activeDrag}
		{@const ghostFeedback = feedback.get(activeDrag.char)}
		<span
			class="keyboard-preview__key keyboard-preview__drag-ghost"
			class:keyboard-preview__key--chiral={ghostFeedback?.kind === 'chiral'}
			class:keyboard-preview__key--magic={ghostFeedback?.kind === 'magic'}
			class:keyboard-preview__key--repeat={ghostFeedback?.kind === 'repeat'}
			class:keyboard-preview__key--active={Boolean(ghostFeedback?.active)}
			style={`left: ${activeDrag.clientX}px; top: ${activeDrag.clientY}px;`}
			aria-hidden="true"
		>
			{@render keyContent({ char: activeDrag.char, slot: activeDrag.slot }, ghostFeedback)}
		</span>
	{/if}
</div>

<style>
	.keyboard-preview {
		--preview-key-size: var(--keyboard-preview-key-size, clamp(2.35rem, 4.7vw, 3.35rem));
		--preview-key-gap: var(--keyboard-preview-key-gap, clamp(0.25rem, 0.65vw, 0.45rem));
		width: 100%;
		overflow-x: auto;
		scrollbar-width: thin;
		scrollbar-color: color-mix(in srgb, var(--text-caption) 70%, transparent) transparent;
	}

	.keyboard-preview__board {
		width: 100%;
		border: none;
		background: transparent;
		box-shadow: none;
	}

	.keyboard-preview__keys {
		position: relative;
		width: max-content;
		margin-inline: auto;
		padding-block: 0.125rem 0.3rem;
	}

	.keyboard-preview__keys--start {
		margin-inline: 0 auto;
	}

	.keyboard-preview__swap-paths {
		position: absolute;
		z-index: 2;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}

	.keyboard-preview__swap-path {
		stroke: var(--adaptive-key);
		stroke-width: 3;
		stroke-linecap: round;
		filter: drop-shadow(0 0 0.2rem color-mix(in srgb, var(--adaptive-key) 52%, transparent));
		opacity: 0.82;
		vector-effect: non-scaling-stroke;
	}

	.keyboard-preview__row,
	.keyboard-preview__half {
		display: flex;
		gap: var(--preview-key-gap);
	}

	.keyboard-preview__row + .keyboard-preview__row {
		margin-top: var(--preview-key-gap);
	}

	.keyboard-preview__row--ortho {
		justify-content: center;
		gap: calc(var(--preview-key-size) * 0.48);
	}

	.keyboard-preview__row--thumbs {
		margin-top: calc(var(--preview-key-gap) * 1.8);
	}

	.keyboard-preview__row--thumbs .keyboard-preview__half--left {
		justify-content: flex-end;
		min-width: calc(var(--preview-key-size) * 5 + var(--preview-key-gap) * 4);
	}

	.keyboard-preview__row--thumbs .keyboard-preview__half--right {
		justify-content: flex-start;
		min-width: calc(var(--preview-key-size) * 5 + var(--preview-key-gap) * 4);
	}

	.keyboard-preview__row--ansi {
		padding-left: var(--preview-row-offset);
	}

	.keyboard-preview__row--ansi-thumbs {
		position: relative;
		width: 100%;
		height: var(--preview-key-size);
	}

	.keyboard-preview__key,
	.keyboard-preview__key-placeholder {
		width: var(--preview-key-size);
		height: var(--preview-key-size);
		flex: 0 0 var(--preview-key-size);
	}

	.keyboard-preview__key {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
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
		font-size: clamp(0.95rem, 2vw, 1.2rem);
		font-weight: 600;
		line-height: 1;
		text-transform: none;
	}

	.keyboard-preview__key--ansi-thumb {
		position: absolute;
		top: 0;
	}

	.keyboard-preview__key--unreachable::after {
		content: '';
		position: absolute;
		inset: 12%;
		background: linear-gradient(
			to top right,
			transparent calc(50% - 0.09rem),
			var(--typing-practice-incorrect) calc(50% - 0.09rem),
			var(--typing-practice-incorrect) calc(50% + 0.09rem),
			transparent calc(50% + 0.09rem)
		);
		pointer-events: none;
	}

	.keyboard-preview__key--actionable {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		cursor: pointer;
		transition:
			border-color 0.15s ease,
			transform 0.15s ease;
	}

	.keyboard-preview__key--actionable:hover {
		border-color: var(--typing-practice-incorrect);
		transform: translateY(-1px);
	}

	.keyboard-preview__key--actionable:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		.keyboard-preview__key--actionable {
			transition: border-color 0.15s ease;
		}

		.keyboard-preview__key--actionable:hover {
			transform: none;
		}
	}

	.keyboard-preview__magic-icon {
		display: inline-flex;
		width: clamp(1.05rem, 2.2vw, 1.35rem);
		height: clamp(1.05rem, 2.2vw, 1.35rem);
		align-items: center;
		justify-content: center;
		color: inherit;
	}

	.keyboard-preview__magic-icon :global(svg) {
		width: 100%;
		height: 100%;
	}

	.keyboard-preview__key--home {
		border-color: color-mix(in srgb, var(--typing-practice-home-key) 82%, var(--border));
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--typing-practice-home-key) 76%, var(--bg-primary)) 0%,
			color-mix(in srgb, var(--typing-practice-home-key) 52%, var(--bg-primary)) 100%
		);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, white 22%, transparent),
			0 2px 0 color-mix(in srgb, var(--typing-practice-home-key) 68%, black),
			0 0 0.4rem color-mix(in srgb, var(--typing-practice-home-key) 24%, transparent);
	}

	.keyboard-preview__key--active {
		border-color: color-mix(in srgb, var(--adaptive-key) 70%, var(--border));
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--adaptive-key) 35%, var(--bg-primary)) 0%,
			color-mix(in srgb, var(--adaptive-key) 20%, var(--bg-primary)) 100%
		);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, white 20%, transparent),
			0 2px 0 color-mix(in srgb, var(--adaptive-key) 42%, black),
			0 0 0.5rem color-mix(in srgb, var(--adaptive-key) 22%, transparent);
		font-size: clamp(0.65rem, 1.45vw, 1rem);
		letter-spacing: -0.02em;
		white-space: nowrap;
	}

	.keyboard-preview__key--chiral,
	.keyboard-preview__key--magic,
	.keyboard-preview__key--repeat {
		border-color: color-mix(in srgb, var(--magic-key) 70%, black);
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--magic-key) 82%, white) 0%,
			var(--magic-key) 100%
		);
		color: var(--magic-key-fg);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, white 22%, transparent),
			0 2px 0 color-mix(in srgb, var(--magic-key) 62%, black),
			0 0 0.4rem color-mix(in srgb, var(--magic-key) 32%, transparent);
	}

	.keyboard-preview__key[data-assigned-finger] {
		background: var(--assigned-finger-color);
		color: var(--finger-fg);
		border-color: color-mix(in srgb, var(--assigned-finger-color) 80%, white);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, white 16%, transparent),
			0 2px 0 color-mix(in srgb, var(--assigned-finger-color) 80%, black),
			0 0.2rem 0.35rem color-mix(in srgb, black 10%, transparent);
	}

	.keyboard-preview__key--home[data-assigned-finger] {
		background: color-mix(in srgb, var(--assigned-finger-color), black var(--finger-home-darken));
	}

	.keyboard-preview__key[data-assigned-finger='LT'],
	.keyboard-preview__key[data-assigned-finger='RT'] {
		color: var(--text-primary);
	}

	.keyboard-preview__key--next {
		outline: 2px solid var(--typing-practice-next-key-decoration);
		outline-offset: -1px;
		filter: drop-shadow(
			0 0 0.35rem color-mix(in srgb, var(--typing-practice-next-key-decoration) 42%, transparent)
		);
	}
	.keyboard-preview__key--chiral {
		--magic-key: var(--chiral-key);
		--magic-key-fg: var(--chiral-key-fg);
	}

	.keyboard-preview__key--draggable {
		cursor: grab;
		user-select: none;
		touch-action: none;
	}

	.keyboard-preview__key--dragging {
		opacity: 0.35;
		cursor: grabbing;
	}

	.keyboard-preview__key--drop-target {
		border-color: var(--accent);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 55%, transparent);
	}

	.keyboard-preview__key--highlighted-slot {
		border-color: var(--accent);
		box-shadow:
			0 0 0 2px color-mix(in srgb, var(--accent) 60%, transparent),
			0 0 0.65rem color-mix(in srgb, var(--accent) 32%, transparent);
		z-index: 3;
	}

	.keyboard-preview__key--modified::before {
		content: '';
		position: absolute;
		top: 0.25rem;
		right: 0.25rem;
		width: 0.32rem;
		height: 0.32rem;
		border-radius: 9999px;
		background: var(--accent);
		box-shadow: 0 0 0 1px var(--bg-primary);
		pointer-events: none;
	}

	.keyboard-preview__key-placeholder--drop-ready {
		border: 1px dashed color-mix(in srgb, var(--border) 75%, var(--text-secondary));
		border-radius: 0.5rem;
	}

	.keyboard-preview__key-placeholder--drop-target {
		border: 1.5px solid var(--accent);
		border-radius: 0.5rem;
		background: color-mix(in srgb, var(--accent) 14%, transparent);
	}

	.keyboard-preview__key-placeholder--highlighted-slot {
		border: 1.5px solid var(--accent);
		border-radius: 0.5rem;
		background: color-mix(in srgb, var(--accent) 18%, transparent);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent);
	}

	.keyboard-preview__drag-ghost {
		position: fixed;
		z-index: 40;
		width: var(--preview-key-size);
		height: var(--preview-key-size);
		transform: translate(-50%, -50%) scale(1.06);
		pointer-events: none;
		box-shadow:
			0 0 0 2px color-mix(in srgb, var(--accent) 65%, transparent),
			0 0.5rem 1.25rem color-mix(in srgb, black 28%, transparent);
	}
</style>
