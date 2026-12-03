<script lang="ts">
	import FingerAssignmentOption from '$lib/components/FingerAssignmentOption.svelte';
	import { remappingPreferencesSignature } from '$lib/typingPracticeRemappingPreferences';
	import { typingPracticeRemappingPools } from '$lib/typingPracticeSpecialWords';
	import LayoutTestArea from '$lib/components/LayoutTestArea.svelte';
	import KeyboardInputConfigControl from '$lib/components/KeyboardInputConfigControl.svelte';
	import LayoutKeyboardWorkspace from '$lib/components/LayoutKeyboardWorkspace.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import type { SegmentedOption } from '$lib/segmentedControl';
	import Tooltip from '$lib/components/Tooltip.svelte';
	import TypingPracticeLessonModal from '$lib/components/TypingPracticeLessonModal.svelte';
	import TypingPracticeLevelsModal from '$lib/components/TypingPracticeLevelsModal.svelte';
	import type { KeyboardWidthTerms } from '$lib/keyboardInputConfig';
	import type { LayoutData } from '$lib/layout';
	import type { KeyboardGeometry } from '$lib/keyboardGeometry';
	import {
		displaySlotForAnglemodLogicalSlot,
		fillPreviewKeyboardRows,
		getAnglemodBottomRowSlots,
		logicalSlotForAnglemodDisplaySlot,
		type DisplayCell
	} from '$lib/layoutDisplay';
	import { keyboardInputTopology } from '$lib/keyboardInputConfig';
	import { topologyPreviewRows } from '$lib/keyboardTopology';
	import {
		resolveLayoutInput,
		type LayoutInputProfile,
		type LayoutInputResult
	} from '$lib/layoutInputBehaviors';
	import {
		buildAdaptiveKeyboardSwapPathsFromFeedback,
		buildLayoutKeyboardFeedback,
		filterAdaptiveKeyboardFeedbackByKeys,
		type LayoutKeyboardPresentation
	} from '$lib/layoutKeyboardFeedback';
	import { withKeyboardInputConfig, type LayoutTestKeyMaps } from '$lib/layoutTestEmulator';
	import {
		collectReachableTargetCharacters,
		typingPracticeWordsForReachability,
		unreachableKeysKey,
		unreachableTargetLayoutKeys
	} from '$lib/layoutKeyReachability';
	import { keyboardInputStore } from '$lib/keyboardInputStore.svelte';
	import {
		calculateTypingPracticeResults,
		countTypingPracticeInputAttempts,
		countTypingPracticeTestCharacters,
		formatTypingPracticeElapsed
	} from '$lib/typingPracticeMetrics';
	import {
		advanceTypingPracticeWord,
		buildTypingPracticePrompt,
		createTypingPracticeSession,
		hasTypingPracticeInputError,
		isTypingPracticeWordComplete,
		typingPracticeCursorIndex,
		updateTypingPracticeInput
	} from '$lib/typingPractice';
	import {
		TYPING_PRACTICE_LESSON_WORD_COUNT,
		type SharedTypingPracticeLessonSource
	} from '$lib/typingPracticeLesson';
	import type { SharedTypingPracticeLesson } from '$lib/typingPracticeLesson.svelte';
	import {
		isTypingPracticeLevelKey,
		resolveNextTypingPracticeKeys,
		resolveSimulatedTypingPracticeThumbInput,
		type TypingPracticeLevel
	} from '$lib/typingPracticeKeyboard';
	import {
		buildTypingPracticeMagicGroupIndexes,
		buildTypingPracticeChiralGroupIndexes
	} from '$lib/typingPracticeMagicGroups';
	import {
		filterTypingPracticeSpecialWords,
		selectTypingPracticeLessonWords
	} from '$lib/typingPracticeSpecialWords';
	import {
		typingPracticeWordsFromText,
		type TypingPracticeLessonSettings
	} from '$lib/typingPracticeText';
	import { uiPrefs } from '$lib/uiPrefs.svelte';
	import { buildTypingPracticeRepeatGroupIndexes } from '$lib/typingPracticeRepeatGroups';
	import { buildTypingPracticeAdaptiveGroupIndexes } from '$lib/typingPracticeAdaptiveGroups';
	import { attachFittedTypingPracticeFont } from '$lib/fitTextToWidth';
	import { trackGoatCounterEvent } from '$lib/goatcounter';
	import {
		applyPracticeKeySwaps,
		collectPreviewSlotChars,
		EMPTY_PRACTICE_KEY_MODIFICATIONS,
		revertPracticeKeyModification,
		swapPracticeKeySlots,
		type PracticeKeyModification,
		type PracticeKeyModificationsUrlState,
		type PracticeKeySlotOrigins
	} from '$lib/typingPracticeKeySwaps';
	import { onDestroy, untrack, type Snippet } from 'svelte';

	const PRACTICE_LEVELS: readonly SegmentedOption<TypingPracticeLevel>[] = [
		{ value: '1', label: '1' },
		{ value: '2', label: '2' },
		{ value: '3', label: '3' },
		{ value: '4', label: '4' },
		{ value: '5', label: '5' }
	];

	interface Props {
		layout: LayoutData;
		level: TypingPracticeLevel;
		onLevelChange?: (level: TypingPracticeLevel) => void;
		rows: DisplayCell[][];
		keyMaps: LayoutTestKeyMaps;
		inputProfile?: LayoutInputProfile;
		disabledMappingIds?: readonly string[];
		onDisabledMappingIdsChange?: (ids: string[]) => void;
		knownMagicTriggers?: readonly string[];
		practiceLesson?: TypingPracticeLessonSettings;
		onPracticeLessonChange?: (lesson: TypingPracticeLessonSettings) => void;
		sharedLesson: SharedTypingPracticeLesson;
		keyboardHeaderStart?: Snippet;
		keyboardHeaderEnd?: Snippet;
		keyboard?: Snippet<[LayoutKeyboardPresentation]>;
		/** Sits above the keyboard, still in the preview column. */
		keyboardLead?: Snippet;
		/** When the editor is showing, size keys to its full slot grid. */
		keyboardWidthTerms?: KeyboardWidthTerms;
		/** Sits beside the keyboard in its own column, independent of mappings. */
		keyboardAside?: Snippet;
		/** Sits under the keyboard, before the option toggles. */
		keyboardBelow?: Snippet;
		/** Replaces the read-only mappings panel when provided. */
		keyboardMappings?: Snippet;
		/** Show `keyboardMappings` even before a compiled profile exists. */
		showKeyboardMappings?: boolean;
		onWorkspaceWidthChange?: (width: number | null) => void;
		/** Smaller prompt, field, and stats for the layout-creator Edit workspace. */
		compact?: boolean;
		geometry?: KeyboardGeometry;
		/** Un-anglemodded display rows when Anglemod rotation is active on top of practice swaps. */
		baseRows?: DisplayCell[][];
		anglemodActive?: boolean;
		/** Temporary practice-only slot swaps keyed by modified current slot -> original slot. */
		practiceKeyOrigins?: PracticeKeySlotOrigins;
		practiceKeyModificationsDisabled?: boolean;
		onPracticeKeyModificationsChange?: (state: PracticeKeyModificationsUrlState) => void;
	}

	const {
		layout,
		level,
		onLevelChange,
		rows,
		baseRows,
		anglemodActive = false,
		keyMaps,
		inputProfile: fullInputProfile,
		disabledMappingIds = [],
		onDisabledMappingIdsChange,
		knownMagicTriggers = [],
		practiceLesson,
		onPracticeLessonChange,
		sharedLesson,
		keyboardHeaderStart,
		keyboardHeaderEnd,
		keyboard,
		keyboardLead,
		keyboardWidthTerms,
		keyboardAside,
		keyboardBelow,
		keyboardMappings,
		showKeyboardMappings = false,
		onWorkspaceWidthChange,
		compact = false,
		geometry,
		practiceKeyOrigins,
		practiceKeyModificationsDisabled = false,
		onPracticeKeyModificationsChange
	}: Props = $props();

	const restrictedLevel = $derived(level !== '5');
	let inputConfigControl = $state<KeyboardInputConfigControl | undefined>(undefined);
	let testAreaRef = $state<LayoutTestArea | undefined>(undefined);
	const levelMap = $derived(uiPrefs.typingPracticeLevelMap);
	const inputProfile = $derived(restrictedLevel ? undefined : fullInputProfile);
	const inputTopology = $derived(keyboardInputTopology(keyboardInputStore.config));
	const missingKeyPolicy = $derived(keyboardInputStore.config.missingKeyPolicy ?? 'preserve');
	const unanglemoddedRows = $derived(baseRows ?? rows);
	const anglemodSlots = $derived(getAnglemodBottomRowSlots(unanglemoddedRows));
	const activeAnglemodSlots = $derived(anglemodActive ? anglemodSlots : []);
	const basePreviewRows = $derived(
		topologyPreviewRows(layout, unanglemoddedRows, inputTopology, missingKeyPolicy) ??
			fillPreviewKeyboardRows(unanglemoddedRows)
	);
	const baseCharBySlot = $derived(collectPreviewSlotChars(basePreviewRows));
	const savedOrigins = $derived(keyboard ? {} : (practiceKeyOrigins ?? {}));
	const modificationsDisabled = $derived(
		!keyboard && practiceKeyModificationsDisabled && Object.keys(savedOrigins).length > 0
	);
	const savedSwaps = $derived(
		applyPracticeKeySwaps({
			layout,
			basePreviewRows,
			keyMaps,
			origins: savedOrigins,
			inputTopology,
			missingKeyPolicy,
			anglemodSlots: activeAnglemodSlots
		})
	);
	const activeSwaps = $derived(
		modificationsDisabled
			? applyPracticeKeySwaps({
					layout,
					basePreviewRows,
					keyMaps,
					origins: {},
					inputTopology,
					missingKeyPolicy,
					anglemodSlots: activeAnglemodSlots
				})
			: savedSwaps
	);
	const effectiveLayout = $derived(activeSwaps.layout);
	const previewRows = $derived(activeSwaps.previewRows);
	const effectiveKeyMaps = $derived(activeSwaps.keyMaps);
	const modifiedSlots = $derived(activeSwaps.modifiedSlots);
	const practiceModifications = $derived(savedSwaps.modifications);
	let hoveredModificationId = $state<string | null>(null);
	const highlightedModifiedSlots = $derived.by(() => {
		if (!hoveredModificationId) return new Set<string>();
		const hovered = practiceModifications.find((mod) => mod.id === hoveredModificationId);
		if (!hovered) return new Set<string>();
		return new Set(
			hovered.slots.map((logicalSlot) =>
				activeAnglemodSlots.length > 0
					? displaySlotForAnglemodLogicalSlot(logicalSlot, activeAnglemodSlots)
					: logicalSlot
			)
		);
	});
	const modificationsHeadingId = $derived(
		`typing-practice-modifications-${layout.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`
	);
	$effect(() => {
		if (
			!keyboard &&
			keyboardInputStore.hydrated &&
			uiPrefs.hydrated &&
			savedSwaps.hasInvalidOrigins &&
			onPracticeKeyModificationsChange
		) {
			untrack(() => onPracticeKeyModificationsChange(EMPTY_PRACTICE_KEY_MODIFICATIONS));
		}
	});
	const enabledCharacters = $derived.by(() => {
		if (!restrictedLevel) return new Set<string>();
		return new Set(
			previewRows
				.flat()
				.filter((cell) => cell.char && isTypingPracticeLevelKey(cell, level, levelMap))
				.map((cell) => cell.char.toLowerCase())
		);
	});
	const customPracticeText = $derived(
		restrictedLevel ? null : (practiceLesson?.customText ?? null)
	);
	const remappingPreferences = $derived(practiceLesson?.remappingPreferences);
	const remappingSignature = $derived(
		restrictedLevel
			? JSON.stringify(['typing-level', level, [...enabledCharacters].sort()])
			: remappingPreferencesSignature(remappingPreferences)
	);
	const remappingPools = $derived(
		typingPracticeRemappingPools(sharedLesson.wordPool, inputProfile, disabledMappingIds)
	);
	const hasRepeatKey = $derived(Boolean(inputProfile?.repeatKey));
	const remappingCounts = $derived({
		magic: remappingPools.magic.length,
		adaptive: remappingPools.adaptive.length,
		chiral: remappingPools.chiral.length,
		...(hasRepeatKey ? { repeat: remappingPools.repeat.length } : {})
	});
	const specialWordsPercent = $derived(
		restrictedLevel ? 0 : (practiceLesson?.specialWordsPercent ?? 0)
	);
	const lessonWordCount = $derived(practiceLesson?.wordCount ?? TYPING_PRACTICE_LESSON_WORD_COUNT);
	const wordPool = $derived(sharedLesson.wordPool);
	const wordPoolStatus = $derived(sharedLesson.wordPoolStatus);
	const displayOptions = $derived(uiPrefs.typingPracticeDisplayOptions);
	const simulateThumbKeys = $derived(
		!restrictedLevel && effectiveLayout.hasThumbKeys && displayOptions.simulateThumbKeys
	);
	const reachableTargetCharacters = $derived(
		collectReachableTargetCharacters(effectiveKeyMaps, effectiveLayout, keyboardInputStore.config, {
			simulateThumbKeys
		})
	);
	const unreachableKeys = $derived([
		...unreachableTargetLayoutKeys(effectiveLayout, reachableTargetCharacters)
	]);
	const unreachableKeySet = $derived(new Set(unreachableKeys));
	const unreachableKeysSignature = $derived(unreachableKeysKey(unreachableKeys));

	function createPracticeSession(excludedWords: readonly string[] = []) {
		if (customPracticeText) {
			return createTypingPracticeSession(typingPracticeWordsFromText(customPracticeText));
		}
		return createTypingPracticeSession(selectAdditionalLessonWords(lessonWordCount, excludedWords));
	}

	const session = $derived(sharedLesson.toPracticeSession());
	const lessonWords = $derived(sharedLesson.sourceWords);
	let lessonModalOpen = $state(false);
	let levelsModalOpen = $state(false);
	let focusWordBank = $state(false);
	function openLessonModal(targetWordBank = false) {
		focusWordBank = targetWordBank;
		lessonModalOpen = true;
	}
	const testCharacterCount = $derived(countTypingPracticeTestCharacters(lessonWords));
	const inputHistory = $derived(sharedLesson.practiceInputHistory);
	const correctAttemptCount = $derived(sharedLesson.correctAttemptCount);
	const incorrectAttemptCount = $derived(sharedLesson.incorrectAttemptCount);
	const startedAtMilliseconds = $derived(sharedLesson.startedAtMilliseconds);
	const endedAtMilliseconds = $derived(sharedLesson.endedAtMilliseconds);
	const currentTimeMilliseconds = $derived(sharedLesson.currentTimeMilliseconds);

	const hasSpecialKeys = $derived(
		effectiveLayout.hasMagicKey ||
			effectiveLayout.hasAdaptiveSwap ||
			effectiveLayout.hasRepeatKey ||
			Boolean(
				inputProfile?.chiralKeys ||
				inputProfile?.magicKeys ||
				inputProfile?.adaptiveSwaps ||
				inputProfile?.repeatKey
			)
	);
	const hasSpecialMappings = $derived(
		Boolean(inputProfile?.chiralKeys || inputProfile?.magicKeys || inputProfile?.adaptiveSwaps)
	);
	const specialCandidateWords = $derived(
		filterTypingPracticeSpecialWords(wordPool, inputProfile, disabledMappingIds)
	);
	const hasAdaptiveSwapPreview = $derived(Boolean(inputProfile?.adaptiveSwaps));
	const hasMagicGroupPreview = $derived(
		Boolean(inputProfile?.magicKeys || inputProfile?.chiralKeys)
	);
	const showSpecialMappings = $derived(hasSpecialMappings && displayOptions.showSpecialKeys);
	const practiceKeyMaps = $derived(
		withKeyboardInputConfig(effectiveKeyMaps, effectiveLayout, keyboardInputStore.config, {
			includeThumbKeys: !simulateThumbKeys
		})
	);
	const showPracticeWorkspace = $derived(Boolean(customPracticeText) || wordPoolStatus === 'ready');
	const thumbKeys = $derived([
		...effectiveLayout.thumbKeysByHand.l.map(({ key }) => key),
		...effectiveLayout.thumbKeysByHand.r.map(({ key }) => key)
	]);
	const practiceComplete = $derived(
		session.totalWordCount > 0 && session.completedWordCount === session.totalWordCount
	);
	const monkeytypeStyle = $derived(displayOptions.testStyle === 'monkeytype');
	const showMonkeytypePrompt = $derived(monkeytypeStyle && !practiceComplete);
	const prompt = $derived(
		buildTypingPracticePrompt(session, showMonkeytypePrompt ? lessonWords : undefined)
	);
	const promptCursorIndex = $derived.by(() => {
		if (!showMonkeytypePrompt) return -1;
		const activeWord = session.remainingWords[0];
		return activeWord ? typingPracticeCursorIndex(activeWord.text, session.input) : -1;
	});
	const magicGroupIndexes = $derived(
		new Map(
			prompt.map((word) => [
				word.id,
				displayOptions.underlineMagicGroups && !word.completed
					? buildTypingPracticeMagicGroupIndexes(
							word.word,
							inputProfile?.magicKeys,
							disabledMappingIds
						)
					: new Set<number>()
			])
		)
	);
	const repeatGroupIndexes = $derived(
		new Map(
			prompt.map((word) => [
				word.id,
				displayOptions.underlineRepeatGroups && !word.completed
					? buildTypingPracticeRepeatGroupIndexes(word.word, inputProfile, disabledMappingIds)
					: new Set<number>()
			])
		)
	);
	const chiralGroupIndexes = $derived(
		new Map(
			prompt.map((word) => [
				word.id,
				displayOptions.underlineMagicGroups && !word.completed
					? buildTypingPracticeChiralGroupIndexes(word.word, inputProfile, disabledMappingIds)
					: new Set<number>()
			])
		)
	);
	const adaptiveGroupIndexes = $derived(
		new Map(
			prompt.map((word) => [
				word.id,
				displayOptions.underlineAdaptiveGroups && !word.completed
					? buildTypingPracticeAdaptiveGroupIndexes(word.word, inputProfile, disabledMappingIds)
					: new Set<number>()
			])
		)
	);
	const inputHasError = $derived(hasTypingPracticeInputError(session));
	const fontFitKey = $derived(
		!showPracticeWorkspace ? 'loading' : practiceComplete ? 'results' : 'lesson'
	);
	const elapsedMilliseconds = $derived(
		startedAtMilliseconds === null
			? 0
			: Math.max((endedAtMilliseconds ?? currentTimeMilliseconds) - startedAtMilliseconds, 0)
	);
	const elapsedTime = $derived(formatTypingPracticeElapsed(elapsedMilliseconds));
	const results = $derived(
		calculateTypingPracticeResults(
			{ correct: correctAttemptCount, incorrect: incorrectAttemptCount },
			Math.max(0, testCharacterCount - sharedLesson.skippedCharacterCount),
			elapsedMilliseconds
		)
	);
	const validNextPracticeKeys = $derived(
		resolveNextTypingPracticeKeys(
			session,
			Object.keys(effectiveLayout.keys).filter(
				(key) => !unreachableKeySet.has(key) && (!restrictedLevel || enabledCharacters.has(key))
			),
			inputProfile,
			inputHistory,
			disabledMappingIds
		)
	);
	const keyboardFeedback = $derived(
		filterAdaptiveKeyboardFeedbackByKeys(
			buildLayoutKeyboardFeedback({
				chiralKeys: displayOptions.showSpecialKeys ? inputProfile?.chiralKeys : undefined,
				magicKeys: displayOptions.showSpecialKeys ? inputProfile?.magicKeys : undefined,
				adaptiveSwaps:
					displayOptions.showSpecialKeys && displayOptions.showAdaptiveSwaps
						? inputProfile?.adaptiveSwaps
						: undefined,
				repeatKey: displayOptions.showSpecialKeys ? inputProfile?.repeatKey : undefined,
				inputHistory,
				disabledMappingIds,
				knownMagicTriggers:
					!restrictedLevel && displayOptions.showSpecialKeys ? knownMagicTriggers : []
			}),
			displayOptions.onlyRelevantAdaptiveSwaps ? validNextPracticeKeys : undefined
		)
	);
	const keyboardSwapPaths = $derived(
		displayOptions.showSpecialKeys &&
			displayOptions.showAdaptiveSwaps &&
			displayOptions.showSwapPaths
			? buildAdaptiveKeyboardSwapPathsFromFeedback(keyboardFeedback)
			: []
	);
	const nextPracticeKeys = $derived(displayOptions.highlightNextKey ? validNextPracticeKeys : []);

	$effect(() => {
		if (startedAtMilliseconds === null || endedAtMilliseconds !== null) return;
		const interval = window.setInterval(() => {
			sharedLesson.currentTimeMilliseconds = Date.now();
		}, 250);
		return () => window.clearInterval(interval);
	});

	function currentLessonSource(customText: string | null): SharedTypingPracticeLessonSource {
		return {
			remappingSignature,
			customText,
			specialWordsPercent,
			wordCount: lessonWordCount,
			specialCandidateSignature: remappingPreferences?.split
				? JSON.stringify(remappingPools)
				: specialCandidateWords.join('\0'),
			unreachableKeysSignature
		};
	}

	function replacePracticeLesson(excludedWords: readonly string[] = []) {
		const nextSession = createPracticeSession(excludedWords);
		sharedLesson.replaceLesson(
			nextSession.remainingWords.map(({ text }) => text),
			untrack(() => currentLessonSource(customPracticeText))
		);
	}

	function selectAdditionalLessonWords(count: number, excludedWords: readonly string[]) {
		return selectTypingPracticeLessonWords({
			words: typingPracticeWordsForReachability(
				restrictedLevel
					? wordPool.filter((word) =>
							Array.from(word).every((character) => enabledCharacters.has(character.toLowerCase()))
						)
					: wordPool,
				unreachableKeySet
			),
			count,
			specialWordsPercent,
			remappingPreferences,
			profile: inputProfile,
			disabledMappingIds,
			excludedWords
		});
	}

	onDestroy(() => {
		sharedLesson.prepareForTabChange({
			customText: customPracticeText,
			customWords: customPracticeText ? typingPracticeWordsFromText(customPracticeText) : [],
			wordCount: lessonWordCount,
			source: untrack(() => currentLessonSource(customPracticeText)),
			selectAdditionalWords: selectAdditionalLessonWords
		});
	});

	$effect(() => {
		// Lesson-source settings always rebuild the lesson; mapping toggles are
		// handled separately so they cannot reset a lesson mid-typing.
		void specialWordsPercent;
		void remappingSignature;
		void lessonWordCount;

		if (customPracticeText) {
			if (
				!untrack(() =>
					sharedLesson.matchesLesson(
						customPracticeText,
						specialWordsPercent,
						lessonWordCount,
						remappingSignature
					)
				)
			) {
				replacePracticeLesson();
			}
			return;
		}

		sharedLesson.ensureWordPool(fetch, practiceLesson?.wordBank ?? 'english1k');
		if (wordPool.length > 0) {
			if (
				!untrack(() =>
					sharedLesson.matchesLesson(null, specialWordsPercent, lessonWordCount, remappingSignature)
				)
			) {
				replacePracticeLesson();
			}
		}
	});

	$effect(() => {
		// While the lesson balances toward special-key words, mapping toggles
		// refresh an untouched lesson so its words match the enabled mappings.
		// Once typing starts, the next restart picks up the change instead.
		if (customPracticeText || specialWordsPercent <= 0) return;
		if (wordPool.length === 0) return;
		const candidateSignature = remappingPreferences?.split
			? JSON.stringify(remappingPools)
			: specialCandidateWords.join('\0');
		if (untrack(() => sharedLesson.hasStarted)) return;
		if (
			untrack(() =>
				sharedLesson.matchesUntouchedRandomSignatures(candidateSignature, unreachableKeysSignature)
			)
		) {
			return;
		}
		replacePracticeLesson();
	});

	$effect(() => {
		// Input-layout / Simulate thumb changes refresh an untouched random lesson so
		// unreachable letters stay out of the word pool. In-progress lessons wait for restart.
		// Key the set by contents so a new layout object (rename) does not reshuffle words.
		if (customPracticeText) return;
		void unreachableKeysSignature;
		if (untrack(() => sharedLesson.hasStarted)) return;
		if (untrack(() => wordPool).length === 0) return;
		if (
			untrack(() =>
				sharedLesson.matchesUntouchedRandomSignatures(
					remappingPreferences?.split
						? JSON.stringify(remappingPools)
						: specialCandidateWords.join('\0'),
					unreachableKeysSignature
				)
			)
		) {
			return;
		}
		replacePracticeLesson();
	});

	function restartPractice(): string {
		replacePracticeLesson(customPracticeText ? [] : lessonWords);
		return sharedLesson.currentSourceInput;
	}

	function savePracticeLesson(lesson: TypingPracticeLessonSettings) {
		lessonModalOpen = false;
		onPracticeLessonChange?.(lesson);
	}

	function markPracticeComplete(now: number) {
		sharedLesson.markComplete(now);
		trackGoatCounterEvent('practice-complete');
	}

	function handleValueChange(input: string): string | undefined {
		if (practiceComplete) return session.input;
		const activeWord = session.remainingWords[0];
		const now = Date.now();
		if (activeWord) {
			const attempts = countTypingPracticeInputAttempts(session.input, input, activeWord.text);
			sharedLesson.recordAttempts(attempts.correct, attempts.incorrect, now);
		}
		const completedWordCount = session.completedWordCount;
		const nextSession = updateTypingPracticeInput(session, input);
		sharedLesson.applyPracticeSession(nextSession, inputHistory);
		if (nextSession.completedWordCount === nextSession.totalWordCount) {
			markPracticeComplete(now);
		}
		return nextSession.completedWordCount > completedWordCount ? nextSession.input : undefined;
	}

	function handleResolvedInput(result: LayoutInputResult): string | undefined {
		if (
			result.text !== ' ' ||
			!session.remainingWords.length ||
			(!displayOptions.spaceSkipsWords && !isTypingPracticeWordComplete(session))
		)
			return undefined;
		const now = Date.now();
		if (!isTypingPracticeWordComplete(session)) {
			// A skipped word must not seed contextual mappings in the next word.
			result.nextHistory = '';
			const length = Array.from(session.remainingWords[0].text).length;
			sharedLesson.skippedWordIds.push(session.remainingWords[0].id);
			sharedLesson.skippedCharacterCount += length + (session.remainingWords.length > 1 ? 1 : 0);
			sharedLesson.recordAttempts(0, Math.max(0, length - Array.from(session.input).length), now);
		} else {
			sharedLesson.recordAttempts(1, 0, now);
		}
		const nextSession = advanceTypingPracticeWord(session, displayOptions.spaceSkipsWords);
		sharedLesson.applyPracticeSession(nextSession, inputHistory);
		if (nextSession.completedWordCount === nextSession.totalWordCount) {
			markPracticeComplete(now);
		}
		return nextSession.input;
	}

	function resolvePracticeInput(history: string, inputText: string): LayoutInputResult {
		if (inputText === ' ' && !inputProfile?.chiralKeys?.keys.some((rule) => rule.key === ' ')) {
			const simulatedThumb = resolveSimulatedTypingPracticeThumbInput(
				session,
				thumbKeys,
				inputProfile,
				history,
				disabledMappingIds
			);
			if (simulatedThumb) return simulatedThumb;
		}
		return resolveLayoutInput(inputProfile, history, inputText, new Set(disabledMappingIds));
	}

	function handleSwapPracticeKeys(fromSlot: string, toSlot: string) {
		if (!onPracticeKeyModificationsChange) return;
		const fromLogical = logicalSlotForAnglemodDisplaySlot(fromSlot, activeAnglemodSlots);
		const toLogical = logicalSlotForAnglemodDisplaySlot(toSlot, activeAnglemodSlots);
		onPracticeKeyModificationsChange({
			origins: swapPracticeKeySlots(savedOrigins, fromLogical, toLogical, baseCharBySlot),
			disabled: false
		});
		testAreaRef?.focus();
	}

	function togglePracticeModificationsDisabled() {
		onPracticeKeyModificationsChange?.({
			origins: savedOrigins,
			disabled: !modificationsDisabled
		});
	}

	function revertPracticeModification(modification: PracticeKeyModification) {
		hoveredModificationId = null;
		const nextOrigins = revertPracticeKeyModification(savedOrigins, modification, baseCharBySlot);
		onPracticeKeyModificationsChange?.(
			Object.keys(nextOrigins).length === 0
				? EMPTY_PRACTICE_KEY_MODIFICATIONS
				: { origins: nextOrigins, disabled: modificationsDisabled }
		);
		testAreaRef?.focus();
	}

	function resetPracticeModifications() {
		hoveredModificationId = null;
		onPracticeKeyModificationsChange?.(EMPTY_PRACTICE_KEY_MODIFICATIONS);
		testAreaRef?.focus();
	}
</script>

<div
	class="typing-practice"
	class:typing-practice--compact={compact}
	{@attach attachFittedTypingPracticeFont(
		compact,
		fontFitKey,
		practiceComplete && !monkeytypeStyle
	)}
>
	{#if !showPracticeWorkspace}
		<div class="typing-practice-load-state">
			{#if wordPoolStatus === 'error'}
				<p class="typing-practice-load-status" role="alert">Unable to load practice words.</p>
				{#if onPracticeLessonChange && !restrictedLevel}
					<button
						type="button"
						class="typing-practice-load-action"
						onclick={() => openLessonModal()}>Use custom text</button
					>
				{/if}
			{:else}
				<p class="typing-practice-load-status" aria-live="polite">Loading...</p>
			{/if}
		</div>
	{:else}
		<div class="typing-practice-surface">
			<div
				class="typing-practice-prompt-row"
				class:typing-practice-prompt-row--monkeytype={showMonkeytypePrompt}
			>
				<div
					class="typing-practice-copy"
					class:typing-practice-copy--results={practiceComplete}
					class:typing-practice-copy--monkeytype={showMonkeytypePrompt}
					class:typing-practice-copy--monkeytype-results={practiceComplete && monkeytypeStyle}
					aria-label={practiceComplete ? 'Typing practice results' : 'Practice words'}
				>
					{#if restrictedLevel && lessonWords.length === 0}
						<span>No practice words use only these enabled keys.</span>
					{:else if prompt.length > 0}
						{#each prompt as word (word.id)}
							<span
								class:typing-practice-word--cursor-after={word.current &&
									promptCursorIndex === word.characters.length}
								data-practice-word={word.word}
								data-current-word={word.current ? 'true' : undefined}
								data-skipped-word={sharedLesson.skippedWordIds.includes(word.id)
									? 'true'
									: undefined}
								data-completed-word={word.completed ? 'true' : undefined}
								data-practice-cursor={word.current && promptCursorIndex === word.characters.length
									? 'true'
									: undefined}
								data-cursor-position={word.current && promptCursorIndex === word.characters.length
									? 'after-word'
									: undefined}
							>
								{#each word.characters as character, characterIndex (characterIndex)}
									<span
										class:typing-practice-character--correct={character.status === 'correct'}
										class:typing-practice-character--incorrect={character.status === 'incorrect'}
										class:typing-practice-character--repeat-group={repeatGroupIndexes
											.get(word.id)
											?.has(characterIndex)}
										data-repeat-group={repeatGroupIndexes.get(word.id)?.has(characterIndex)
											? 'true'
											: undefined}
										class:typing-practice-character--magic-group={magicGroupIndexes
											.get(word.id)
											?.has(characterIndex)}
										class:typing-practice-character--chiral-group={chiralGroupIndexes
											.get(word.id)
											?.has(characterIndex)}
										data-chiral-group={chiralGroupIndexes.get(word.id)?.has(characterIndex)
											? 'true'
											: undefined}
										class:typing-practice-character--adaptive-group={adaptiveGroupIndexes
											.get(word.id)
											?.has(characterIndex)}
										class:typing-practice-character--cursor={word.current &&
											characterIndex === promptCursorIndex}
										data-magic-group={magicGroupIndexes.get(word.id)?.has(characterIndex)
											? 'true'
											: undefined}
										data-adaptive-group={adaptiveGroupIndexes.get(word.id)?.has(characterIndex)
											? 'true'
											: undefined}
										data-practice-cursor={word.current && characterIndex === promptCursorIndex
											? 'true'
											: undefined}
										data-cursor-position={word.current && characterIndex === promptCursorIndex
											? 'before-character'
											: undefined}
										data-character-status={character.status}>{character.character}</span
									>
								{/each}
							</span>
						{/each}
					{:else}
						<span>Accuracy: {results.accuracyPercent.toFixed(2)}%</span>
						<span>WPM: {results.wordsPerMinute.toFixed(2)}</span>
					{/if}
				</div>
				{#if onPracticeLessonChange}
					<button
						type="button"
						class="typing-practice-lesson-action"
						aria-label="Practice lesson settings"
						title="Practice lesson settings"
						onclick={() => openLessonModal()}
					>
						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<circle cx="12" cy="12" r="3" />
							<path
								d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"
							/>
						</svg>
					</button>
				{/if}
			</div>

			<div class="typing-practice-input" class:typing-practice-input--monkeytype={monkeytypeStyle}>
				<LayoutTestArea
					bind:this={testAreaRef}
					keyMaps={practiceKeyMaps}
					{inputProfile}
					{disabledMappingIds}
					variant="practice"
					{compact}
					placeholder={practiceComplete ? 'Press ESC for more practice' : ''}
					ariaLabel="Typing practice input"
					focusOnMount={!keyboard}
					invalid={inputHasError}
					value={session.input}
					onValueChange={handleValueChange}
					resolveInput={simulateThumbKeys ? resolvePracticeInput : undefined}
					onResolvedInput={handleResolvedInput}
					onInputHistoryChange={(history) => (sharedLesson.practiceInputHistory = history)}
					onEscape={restartPractice}
				/>
				<div class="typing-practice-status" aria-label="Typing practice status">
					<span
						class="typing-practice-status__count"
						aria-label={`${session.completedWordCount} of ${session.totalWordCount} words complete`}
						>{session.completedWordCount}/{session.totalWordCount}</span
					>
					{#if !customPracticeText}
						<span class="typing-practice-status__credit">
							Word bank source:<br />
							<a href="https://monkeytype.com/" target="_blank" rel="noopener noreferrer">
								monkeytype <span aria-hidden="true">↗</span>
							</a>
							({#if onPracticeLessonChange}<button
									type="button"
									class="word-bank-source-button"
									onclick={() => openLessonModal(true)}
									>{practiceLesson?.wordBank === 'english10k'
										? 'english_10k'
										: 'english_1k'}</button
								>{:else}{practiceLesson?.wordBank === 'english10k'
									? 'english_10k'
									: 'english_1k'}{/if})
						</span>
					{/if}
					<span class="typing-practice-status__time" aria-label={`Elapsed time: ${elapsedTime}`}
						>{elapsedTime}</span
					>
				</div>
			</div>
		</div>
	{/if}

	{#snippet practiceBelow()}
		{#if keyboardBelow}
			{@render keyboardBelow()}
		{/if}
		{#if !keyboard && practiceModifications.length > 0}
			<section
				class="typing-practice-modifications"
				class:typing-practice-modifications--disabled={modificationsDisabled}
				aria-labelledby={modificationsHeadingId}
				data-practice-modifications
				data-practice-modifications-disabled={modificationsDisabled ? 'true' : undefined}
			>
				<div class="typing-practice-modifications__header">
					<h3 id={modificationsHeadingId} class="typing-practice-modifications__title">
						Modifications
					</h3>
					<div class="typing-practice-modifications__actions">
						<button
							type="button"
							class="filter-reset-button typing-practice-modifications__toggle"
							class:typing-practice-modifications__toggle--enable={modificationsDisabled}
							onclick={togglePracticeModificationsDisabled}
						>
							{modificationsDisabled ? 'Enable' : 'Disable'}
						</button>
						<button
							type="button"
							class="filter-reset-button typing-practice-modifications__reset"
							onclick={resetPracticeModifications}
						>
							Reset
						</button>
					</div>
				</div>
				<ul class="typing-practice-modifications__list">
					{#each practiceModifications as mod (mod.id)}
						<li
							class="typing-practice-modifications__item"
							aria-label={mod.ariaLabel}
							onmouseenter={() => (hoveredModificationId = mod.id)}
							onmouseleave={() => {
								if (hoveredModificationId === mod.id) hoveredModificationId = null;
							}}
							onfocusin={() => (hoveredModificationId = mod.id)}
							onfocusout={(event) => {
								if (
									!event.currentTarget.contains(event.relatedTarget as Node | null) &&
									hoveredModificationId === mod.id
								) {
									hoveredModificationId = null;
								}
							}}
						>
							{#if mod.kind === 'swap'}
								<span class="typing-practice-modifications__content">
									<kbd>{mod.keys[0]}</kbd>
									<span class="typing-practice-modifications__op" aria-hidden="true">↔</span>
									<kbd>{mod.keys[1]}</kbd>
								</span>
							{:else}
								<span class="typing-practice-modifications__content">
									<kbd>{mod.key}</kbd>
									<span class="typing-practice-modifications__text">moved to</span>
									{#if mod.targetKey}
										<span class="typing-practice-modifications__target">
											<kbd>{mod.targetKey}</kbd><span class="typing-practice-modifications__text"
												>'s spot</span
											>
										</span>
									{:else}
										<span class="typing-practice-modifications__slot">{mod.targetSlotLabel}</span>
									{/if}
								</span>
							{/if}
							<button
								type="button"
								class="typing-practice-modifications__remove"
								aria-label={`Revert ${mod.ariaLabel}`}
								title="Revert"
								onclick={() => revertPracticeModification(mod)}
							>
								×
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/snippet}

	{#if showPracticeWorkspace || keyboard}
		<LayoutKeyboardWorkspace
			layout={effectiveLayout}
			{geometry}
			rows={unanglemoddedRows}
			{previewRows}
			{anglemodActive}
			{anglemodSlots}
			feedback={keyboardFeedback}
			swapPaths={keyboardSwapPaths}
			highlightedKeys={nextPracticeKeys}
			{unreachableKeys}
			highlightHomeKeys={displayOptions.colorHomeKeys}
			typingPracticeLevel={level}
			typingPracticeLevelMap={levelMap}
			showFingerAssignments={displayOptions.showFingerAssignments}
			{inputProfile}
			{disabledMappingIds}
			{onDisabledMappingIdsChange}
			showMappings={showKeyboardMappings || showSpecialMappings}
			{keyboard}
			{keyboardLead}
			{keyboardWidthTerms}
			aside={keyboardAside}
			belowKeyboard={keyboardBelow || (!keyboard && practiceModifications.length > 0)
				? practiceBelow
				: undefined}
			mappings={keyboardMappings}
			onWidthChange={onWorkspaceWidthChange}
			onConfigureTopologyMismatch={() => inputConfigControl?.openModal('#keyboard-input-topology')}
			onSwapKeys={!keyboard && !modificationsDisabled && onPracticeKeyModificationsChange
				? handleSwapPracticeKeys
				: undefined}
			modifiedSlots={!keyboard ? modifiedSlots : undefined}
			highlightedSlots={!keyboard ? highlightedModifiedSlots : undefined}
		>
			{#snippet header()}
				<div class="typing-practice-header-lead">
					{#if keyboardHeaderStart}
						{@render keyboardHeaderStart()}
					{/if}
					<div class="typing-practice-header-row">
						<KeyboardInputConfigControl bind:this={inputConfigControl} />
						{#if !keyboard && onLevelChange}
							<div class="typing-practice-level">
								<span class="typing-practice-level-label">Typing level</span>
								<SegmentedControl
									value={level}
									options={PRACTICE_LEVELS}
									ariaLabel="Typing level"
									class="typing-practice-level-switch"
									onChange={onLevelChange}
								/>
								<button
									type="button"
									class="typing-practice-level-settings"
									aria-label="Configure typing levels"
									title="Configure typing levels"
									onclick={() => (levelsModalOpen = true)}
								>
									<svg
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<circle cx="12" cy="12" r="3" />
										<path
											d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"
										/>
									</svg>
								</button>
							</div>
						{/if}
					</div>
				</div>
				{#if keyboardHeaderEnd}
					{@render keyboardHeaderEnd()}
				{/if}
			{/snippet}
			{#snippet options()}
				{#if !keyboard}<FingerAssignmentOption
						checked={displayOptions.showFingerAssignments}
						onChange={(checked) =>
							uiPrefs.setTypingPracticeDisplayOption('showFingerAssignments', checked)}
					/>{/if}
				<ToggleSwitch
					checked={displayOptions.highlightNextKey}
					label="Highlight next key"
					onCheckedChange={(checked) =>
						uiPrefs.setTypingPracticeDisplayOption('highlightNextKey', checked)}
				/>
				<ToggleSwitch
					checked={displayOptions.colorHomeKeys}
					label="Color home keys"
					onCheckedChange={(checked) =>
						uiPrefs.setTypingPracticeDisplayOption('colorHomeKeys', checked)}
				/>
				{#if effectiveLayout.hasThumbKeys && !restrictedLevel}
					<div class="typing-practice-simulate-thumbs-option" data-simulate-thumb-keys-option>
						<ToggleSwitch
							checked={displayOptions.simulateThumbKeys}
							label="Simulate thumb keys"
							onCheckedChange={(checked) =>
								uiPrefs.setTypingPracticeDisplayOption('simulateThumbKeys', checked)}
						/>
						<Tooltip
							alwaysVisible
							text="When enabled, Space simulates whichever thumb key produces the next required character, including Magic or Repeat. An explicitly defined Space chiral takes precedence. Otherwise, between words it types a normal space. Configured thumb mappings are ignored."
						/>
					</div>
				{/if}
				{#if hasSpecialKeys}
					<ToggleSwitch
						checked={displayOptions.showSpecialKeys}
						label="Show special keys"
						onCheckedChange={(checked) =>
							uiPrefs.setTypingPracticeDisplayOption('showSpecialKeys', checked)}
					/>
				{/if}
				{#if hasRepeatKey}
					<ToggleSwitch
						checked={displayOptions.underlineRepeatGroups}
						label="Underline repeat group"
						onCheckedChange={(checked) =>
							uiPrefs.setTypingPracticeDisplayOption('underlineRepeatGroups', checked)}
					/>
				{/if}
				{#if hasMagicGroupPreview}
					<ToggleSwitch
						checked={displayOptions.underlineMagicGroups}
						label={inputProfile?.chiralKeys
							? inputProfile.magicKeys
								? 'Underline magic and chiral groups'
								: 'Underline chiral group'
							: 'Underline magic group'}
						onCheckedChange={(checked) =>
							uiPrefs.setTypingPracticeDisplayOption('underlineMagicGroups', checked)}
					/>
				{/if}
				{#if hasAdaptiveSwapPreview}
					<ToggleSwitch
						checked={displayOptions.showAdaptiveSwaps}
						label="Show adaptive swaps"
						onCheckedChange={(checked) =>
							uiPrefs.setTypingPracticeDisplayOption('showAdaptiveSwaps', checked)}
					/>
					<ToggleSwitch
						checked={displayOptions.underlineAdaptiveGroups}
						label="Underline adaptive group"
						onCheckedChange={(checked) =>
							uiPrefs.setTypingPracticeDisplayOption('underlineAdaptiveGroups', checked)}
					/>
					{#if displayOptions.showAdaptiveSwaps}
						<ToggleSwitch
							checked={displayOptions.onlyRelevantAdaptiveSwaps}
							label="Only show relevant swaps"
							onCheckedChange={(checked) =>
								uiPrefs.setTypingPracticeDisplayOption('onlyRelevantAdaptiveSwaps', checked)}
						/>
						<ToggleSwitch
							checked={displayOptions.showSwapPaths}
							label="Show swap paths"
							onCheckedChange={(checked) =>
								uiPrefs.setTypingPracticeDisplayOption('showSwapPaths', checked)}
						/>
					{/if}
				{/if}
				<ToggleSwitch
					checked={displayOptions.spaceSkipsWords}
					label="Allow incorrect words"
					onCheckedChange={(checked) =>
						uiPrefs.setTypingPracticeDisplayOption('spaceSkipsWords', checked)}
				/>
			{/snippet}
		</LayoutKeyboardWorkspace>
	{/if}
</div>

{#if !keyboard && onLevelChange}
	<TypingPracticeLevelsModal
		open={levelsModalOpen}
		{levelMap}
		initialLevel={level === '5' ? '1' : level}
		rows={previewRows}
		geometry={geometry ?? uiPrefs.keyboardGeometry}
		thumbKeysByHand={effectiveLayout.thumbKeysByHand}
		{wordPool}
		unreachableKeys={unreachableKeySet}
		onClose={() => (levelsModalOpen = false)}
		onSave={(nextMap) => {
			uiPrefs.setTypingPracticeLevelMap(nextMap);
			levelsModalOpen = false;
		}}
	/>
{/if}

{#if onPracticeLessonChange}
	<TypingPracticeLessonModal
		open={lessonModalOpen}
		{focusWordBank}
		{restrictedLevel}
		lesson={{
			wordBank: practiceLesson?.wordBank,
			remappingPreferences,
			customText: practiceLesson?.customText ?? null,
			specialWordsPercent: practiceLesson?.specialWordsPercent ?? 0,
			wordCount: lessonWordCount
		}}
		initialText={lessonWords.join(' ')}
		specialWordsAvailable={hasSpecialMappings || hasRepeatKey}
		specialWordCount={specialCandidateWords.length}
		{remappingCounts}
		wordCount={wordPool.length}
		testStyle={displayOptions.testStyle}
		onTestStyleChange={(value) => uiPrefs.setTypingPracticeDisplayOption('testStyle', value)}
		onClose={() => (lessonModalOpen = false)}
		onSave={savePracticeLesson}
	/>
{/if}

<style>
	.word-bank-source-button {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.word-bank-source-button:hover {
		color: var(--text-secondary);
		text-decoration: underline;
	}
	.word-bank-source-button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		border-radius: 0.2rem;
	}

	.typing-practice {
		--typing-practice-font-size: 2.5rem;
		--typing-practice-monkeytype-font-size: 1.5rem;
		min-width: 0;
	}

	.typing-practice--compact {
		--typing-practice-font-size: 1.375rem;
		--typing-practice-monkeytype-font-size: 1.125rem;
	}

	.typing-practice-surface {
		min-width: 0;
		width: 100%;
	}

	.typing-practice-load-state {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
	}

	.typing-practice-load-action {
		border: 1px solid var(--border);
		border-radius: 0.375rem;
		padding: 0.45rem 0.7rem;
		background: var(--bg-secondary);
		color: var(--text-primary);
		font: inherit;
		cursor: pointer;
	}

	.typing-practice-load-action:hover {
		border-color: var(--accent);
	}

	.typing-practice-header-lead {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		align-items: stretch;
		gap: 0.5rem;
	}

	.typing-practice-header-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 0.75rem;
		min-width: 0;
	}

	.typing-practice-level {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		flex-shrink: 0;
	}

	.typing-practice-level-label {
		color: var(--text-secondary);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1rem;
		white-space: nowrap;
	}

	.typing-practice-level-settings {
		display: inline-flex;
		width: 1.375rem;
		height: 1.375rem;
		flex: none;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 0;
		border-radius: 9999px;
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
	}

	.typing-practice-level-settings:hover {
		background-color: color-mix(in srgb, var(--text-secondary) 12%, transparent);
		color: var(--text-primary);
	}

	.typing-practice-level-settings:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
		outline-offset: 0.1rem;
	}

	.typing-practice-level-settings svg {
		width: 0.875rem;
		height: 0.875rem;
	}

	.typing-practice-level :global(.typing-practice-level-switch) {
		display: grid;
		grid-template-columns: repeat(5, minmax(1.45rem, 1fr));
		gap: 0.125rem;
		padding: 0.125rem;
		border: 1px solid var(--border);
		border-radius: 0.375rem;
		background-color: var(--bg-primary);
	}

	.typing-practice-level :global(.segmented-control-option) {
		min-width: 0;
		padding: 0.125rem 0.35rem;
		border: 1px solid transparent;
		border-radius: 0.25rem;
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.2;
		cursor: pointer;
	}

	.typing-practice-level
		:global(.segmented-control-option:hover:not(.segmented-control-option--selected)) {
		color: var(--text-primary);
	}

	.typing-practice-level :global(.segmented-control-option--selected) {
		border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
		background-color: color-mix(in srgb, var(--accent) 14%, var(--bg-primary));
		color: var(--accent);
		font-weight: 600;
	}

	.typing-practice-level :global(.segmented-control-option:focus-visible) {
		outline: none;
		box-shadow: 0 0 0 2px var(--accent);
	}

	.typing-practice-simulate-thumbs-option {
		display: flex;
		width: max-content;
		max-width: 100%;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}

	.typing-practice-simulate-thumbs-option :global(.toggle-switch) {
		width: auto;
		flex: 0 1 auto;
	}

	.typing-practice-load-status {
		margin: 0;
		color: var(--text-secondary);
		font-family:
			ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
		font-size: var(--typing-practice-font-size);
		font-weight: 600;
		line-height: 1.2;
		letter-spacing: 0.015em;
		white-space: nowrap;
	}

	.typing-practice-prompt-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.typing-practice-copy {
		display: flex;
		flex-wrap: nowrap;
		gap: 0.55em;
		width: 100%;
		min-width: 0;
		flex: 1 1 auto;
		color: var(--text-primary);
		font-family:
			ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
		font-size: var(--typing-practice-font-size);
		font-weight: 600;
		line-height: 1.2;
		letter-spacing: 0.015em;
		overflow: hidden;
		white-space: nowrap;
	}

	.typing-practice-copy > [data-practice-word] {
		flex: none;
	}

	.typing-practice-prompt-row--monkeytype {
		align-items: flex-start;
	}

	.typing-practice-copy--monkeytype {
		flex-wrap: wrap;
		gap: 0.35em 0.55em;
		color: var(--typing-practice-monkeytype-pending);
		font-size: var(--typing-practice-monkeytype-font-size);
		line-height: 1.35;
		overflow: visible;
		white-space: normal;
	}

	.typing-practice-copy--monkeytype [data-completed-word='true'] {
		color: var(--typing-practice-monkeytype-correct);
	}

	.typing-practice-copy--monkeytype [data-skipped-word='true'] {
		color: var(--typing-practice-incorrect);
	}

	.typing-practice-character--cursor,
	.typing-practice-word--cursor-after {
		position: relative;
	}

	.typing-practice-character--cursor::before,
	.typing-practice-word--cursor-after::after {
		position: absolute;
		top: 0.08em;
		bottom: 0.08em;
		left: -0.08em;
		width: 0.08em;
		border-radius: 999px;
		background: var(--typing-practice-monkeytype-caret);
		content: '';
		pointer-events: none;
	}

	.typing-practice-word--cursor-after::after {
		right: -0.08em;
		left: auto;
	}

	.typing-practice-copy--results {
		justify-content: space-between;
		font-variant-numeric: tabular-nums;
	}

	.typing-practice-copy--monkeytype-results {
		font-size: var(--typing-practice-monkeytype-font-size);
	}

	.typing-practice-lesson-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.5rem;
		height: 2.5rem;
		flex: none;
		margin-left: auto;
		padding: 0;
		border: 0;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
	}

	.typing-practice-lesson-action:hover {
		background: var(--bg-secondary);
		color: var(--text-primary);
	}

	.typing-practice-lesson-action:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.typing-practice-lesson-action svg {
		width: 1.5rem;
		height: 1.5rem;
	}

	.typing-practice-character--correct {
		color: var(--typing-practice-correct);
	}

	.typing-practice-character--incorrect {
		color: var(--typing-practice-incorrect);
	}

	.typing-practice-copy--monkeytype .typing-practice-character--correct {
		color: var(--typing-practice-monkeytype-correct);
	}

	.typing-practice-copy--monkeytype .typing-practice-character--incorrect {
		color: var(--typing-practice-monkeytype-incorrect);
	}

	.typing-practice-character--repeat-group,
	.typing-practice-character--chiral-group,
	.typing-practice-character--magic-group,
	.typing-practice-character--adaptive-group {
		text-decoration-line: underline;
		text-decoration-thickness: 0.08em;
		text-underline-offset: 0.12em;
	}

	.typing-practice-character--repeat-group {
		text-decoration-style: wavy;
	}

	.typing-practice-character--repeat-group,
	.typing-practice-character--magic-group {
		text-decoration-color: var(--magic-key);
	}

	.typing-practice-character--chiral-group {
		text-decoration-color: var(--chiral-key);
	}

	.typing-practice-character--adaptive-group {
		text-decoration-color: var(--adaptive-key);
	}

	.typing-practice-input {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin-top: clamp(0.75rem, 2vh, 1.5rem);
		margin-bottom: clamp(1.5rem, 3vh, 2.5rem);
		min-width: 0;
	}

	.typing-practice-input--monkeytype {
		--typing-practice-font-size: var(--typing-practice-monkeytype-font-size);
		--typing-practice-input-height: 3.5rem;
		--typing-practice-input-padding: 0.5rem 1rem;
	}

	.typing-practice-status {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: center;
		gap: 1rem;
		padding-inline: clamp(1rem, 8%, 4rem);
		color: var(--text-secondary);
		font-family:
			ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
		font-size: clamp(1.25rem, 3vw, 2rem);
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		line-height: 1.2;
	}

	.typing-practice-status__count {
		grid-column: 1;
		justify-self: start;
	}

	.typing-practice-status__credit {
		grid-column: 2;
		justify-self: center;
		color: color-mix(in srgb, var(--text-secondary) 60%, transparent);
		font-size: clamp(0.625rem, 1.25vw, 0.75rem);
		font-weight: 500;
		text-align: center;
	}

	.typing-practice-status__credit a {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		color: inherit;
		text-decoration: none;
	}

	.typing-practice-status__credit a:hover {
		color: var(--text-secondary);
		text-decoration: underline;
	}

	.typing-practice-status__credit a:focus-visible {
		border-radius: 0.2rem;
		outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
		outline-offset: 0.15rem;
	}

	.typing-practice-status__time {
		grid-column: 3;
		justify-self: end;
	}

	.typing-practice--compact .typing-practice-lesson-action {
		width: 1.75rem;
		height: 1.75rem;
	}

	.typing-practice--compact .typing-practice-lesson-action svg {
		width: 1.125rem;
		height: 1.125rem;
	}

	.typing-practice--compact .typing-practice-input {
		gap: 0.4rem;
		margin-top: 0.5rem;
		margin-bottom: 1.25rem;
	}

	.typing-practice--compact .typing-practice-input--monkeytype {
		--typing-practice-input-height: 2.25rem;
		--typing-practice-input-padding: 0.25rem 0.75rem;
	}

	.typing-practice--compact .typing-practice-status {
		gap: 0.5rem;
		padding-inline: 0.5rem;
		font-size: 0.875rem;
	}

	.typing-practice--compact .typing-practice-status__credit {
		font-size: 0.625rem;
	}

	.typing-practice-modifications {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.55rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 0.625rem;
		background: color-mix(in srgb, var(--bg-secondary) 82%, var(--bg-primary));
		min-width: 0;
	}

	.typing-practice-modifications__header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		min-width: 0;
	}

	.typing-practice-modifications__title {
		margin: 0;
		color: var(--text-secondary);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1.25rem;
	}

	.typing-practice-modifications__actions {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		flex-shrink: 0;
	}

	.typing-practice-modifications--disabled .typing-practice-modifications__list {
		opacity: 0.55;
	}

	.typing-practice-modifications--disabled .typing-practice-modifications__item kbd {
		border-style: dashed;
	}

	.typing-practice-modifications__list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
		min-width: 0;
	}

	.typing-practice-modifications__item {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.2rem 0.25rem 0.2rem 0.45rem;
		border: 1px solid var(--border);
		border-radius: 0.45rem;
		background: var(--bg-primary);
		color: var(--text-primary);
		font-size: 0.8125rem;
		line-height: 1.3;
		transition: border-color 0.12s ease;
	}

	.typing-practice-modifications__item:hover,
	.typing-practice-modifications__item:focus-within {
		border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
	}

	.typing-practice-modifications__content {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.28rem;
	}

	.typing-practice-modifications__target {
		display: inline-flex;
		align-items: baseline;
		gap: 0.08rem;
	}

	.typing-practice-modifications__item kbd {
		display: inline-flex;
		min-width: 1.35rem;
		min-height: 1.35rem;
		align-items: center;
		justify-content: center;
		padding: 0.08rem 0.3rem;
		border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
		border-radius: 0.3rem;
		background: color-mix(in srgb, var(--bg-secondary) 45%, var(--bg-primary));
		color: var(--text-primary);
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-weight: 600;
	}

	.typing-practice-modifications__op,
	.typing-practice-modifications__text {
		color: var(--text-secondary);
		font-size: 0.75rem;
	}

	.typing-practice-modifications__slot {
		color: var(--text-secondary);
		font-size: 0.75rem;
		font-weight: 500;
	}

	.typing-practice-modifications__remove {
		display: inline-flex;
		width: 1.25rem;
		height: 1.25rem;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 0;
		border-radius: 0.3rem;
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.95rem;
		line-height: 1;
		cursor: pointer;
		transition:
			background-color 0.12s ease,
			color 0.12s ease;
	}

	.typing-practice-modifications__remove:hover {
		background: color-mix(in srgb, var(--accent) 14%, transparent);
		color: var(--text-primary);
	}

	.typing-practice-modifications__remove:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
</style>
