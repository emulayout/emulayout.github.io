/**
 * Shell UI preferences shared across the app (app bar, tooltips, etc.).
 */
import {
	DEFAULT_STATS_CORPUS,
	parseStatsCorpus,
	STATS_CORPUS_STORAGE_KEY,
	type StatsAnalyzer,
	type StatsCorpus
} from '$lib/statsAnalyzers';
import {
	LAYOUT_DETAIL_STATS_ANALYZERS_STORAGE_KEY,
	normalizeLayoutDetailStatsAnalyzers,
	parseLayoutDetailStatsAnalyzers
} from '$lib/layoutDetailStatsPrefs';
import {
	createDefaultTypingPracticeDisplayOptions,
	parseTypingPracticeDisplayOptions,
	serializeTypingPracticeDisplayOptions,
	TYPING_PRACTICE_DISPLAY_OPTIONS_STORAGE_KEY,
	type TypingPracticeDisplayOptions
} from '$lib/typingPracticePrefs';
import {
	createDefaultTypingPracticeLevelMap,
	isDefaultTypingPracticeLevelMap,
	normalizeTypingPracticeLevelMap,
	parseTypingPracticeLevelMap,
	serializeTypingPracticeLevelMap,
	TYPING_PRACTICE_LEVELS_STORAGE_KEY,
	type TypingPracticeLevelMap
} from '$lib/typingPracticeLevels';
import {
	createDefaultTypingPracticeLessonSettings,
	parseTypingPracticeLessonSettings,
	serializeTypingPracticeLessonSettings,
	TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY,
	type TypingPracticeLessonSettings
} from '$lib/typingPracticeText';
import {
	createDefaultLayoutTestAreaDisplayOptions,
	LAYOUT_TEST_AREA_DISPLAY_OPTIONS_STORAGE_KEY,
	parseLayoutTestAreaDisplayOptions,
	serializeLayoutTestAreaDisplayOptions,
	type LayoutTestAreaDisplayOptions
} from '$lib/layoutTestAreaPrefs';
import { goatcounterPracticeSettingEvent, trackGoatCounterEvent } from '$lib/goatcounter';
import {
	DEFAULT_KEYBOARD_GEOMETRY,
	KEYBOARD_GEOMETRY_STORAGE_KEY,
	parseKeyboardGeometry,
	type KeyboardGeometry
} from '$lib/keyboardGeometry';

function readStoredItem(key: string): string | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
	} catch {
		return null;
	}
}

function writeStoredItem(key: string, value: string): void {
	try {
		if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
	} catch {
		// Ignore storage restrictions or quota errors.
	}
}

function removeStoredItem(key: string): void {
	try {
		if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
	} catch {
		// Ignore storage restrictions or quota errors.
	}
}

class UiPrefs {
	/** When true, help `Tooltip`s are shown. Off by default. */
	hintsEnabled = $state(false);
	/** Cyanophage finger-distance bars are shown by default in the visual stats view. */
	fingerDistanceBars = $state(true);
	/** Dump-backed corpus for cmini / Mana2 stats. Cyanophage ignores this. */
	statsCorpus = $state<StatsCorpus>(DEFAULT_STATS_CORPUS);
	/** Viewer-owned physical geometry for catalog rendering and geometry-sensitive integrations. */
	keyboardGeometry = $state<KeyboardGeometry>(DEFAULT_KEYBOARD_GEOMETRY);
	/** Persisted analyzer columns for layout-detail stats; null means use the data-driven default. */
	layoutDetailStatsAnalyzers = $state<StatsAnalyzer[] | null>(null);
	/** Persisted visual guidance and contextual-preview options for Typing practice. */
	typingPracticeDisplayOptions = $state<TypingPracticeDisplayOptions>(
		createDefaultTypingPracticeDisplayOptions()
	);
	/** Persisted lesson source prefs. URL params overlay these until the user saves. */
	typingPracticeLessonSettings = $state<TypingPracticeLessonSettings>(
		createDefaultTypingPracticeLessonSettings()
	);
	/** Persisted physical-position level assignments for Typing practice. */
	typingPracticeLevelMap = $state<TypingPracticeLevelMap>(createDefaultTypingPracticeLevelMap());
	/** Persisted visual guidance and contextual-preview options for Layout test area. */
	layoutTestAreaDisplayOptions = $state<LayoutTestAreaDisplayOptions>(
		createDefaultLayoutTestAreaDisplayOptions()
	);
	/** True after `hydrate()` reads localStorage (avoids applying defaults over persisted values). */
	hydrated = $state(false);

	hydrate() {
		this.hintsEnabled = readStoredItem('hintsEnabled') === 'true';
		this.fingerDistanceBars = readStoredItem('fingerDistanceDisplay') !== 'hidden';
		this.statsCorpus = parseStatsCorpus(readStoredItem(STATS_CORPUS_STORAGE_KEY));
		this.keyboardGeometry = parseKeyboardGeometry(readStoredItem(KEYBOARD_GEOMETRY_STORAGE_KEY));
		this.layoutDetailStatsAnalyzers = parseLayoutDetailStatsAnalyzers(
			readStoredItem(LAYOUT_DETAIL_STATS_ANALYZERS_STORAGE_KEY)
		);
		this.typingPracticeDisplayOptions = parseTypingPracticeDisplayOptions(
			readStoredItem(TYPING_PRACTICE_DISPLAY_OPTIONS_STORAGE_KEY)
		);
		this.typingPracticeLessonSettings = parseTypingPracticeLessonSettings(
			readStoredItem(TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY)
		);
		this.typingPracticeLevelMap = parseTypingPracticeLevelMap(
			readStoredItem(TYPING_PRACTICE_LEVELS_STORAGE_KEY)
		);
		this.layoutTestAreaDisplayOptions = parseLayoutTestAreaDisplayOptions(
			readStoredItem(LAYOUT_TEST_AREA_DISPLAY_OPTIONS_STORAGE_KEY)
		);
		this.hydrated = true;
	}

	toggleHints() {
		this.hintsEnabled = !this.hintsEnabled;
		writeStoredItem('hintsEnabled', String(this.hintsEnabled));
	}

	setFingerDistanceBars(value: boolean) {
		this.fingerDistanceBars = value;
		writeStoredItem('fingerDistanceDisplay', value ? 'visible' : 'hidden');
	}

	setStatsCorpus(value: StatsCorpus) {
		this.statsCorpus = value;
		writeStoredItem(STATS_CORPUS_STORAGE_KEY, value);
	}

	setKeyboardGeometry(value: KeyboardGeometry) {
		this.keyboardGeometry = value;
		writeStoredItem(KEYBOARD_GEOMETRY_STORAGE_KEY, value);
	}

	setLayoutDetailStatsAnalyzers(values: Iterable<StatsAnalyzer>) {
		this.layoutDetailStatsAnalyzers = normalizeLayoutDetailStatsAnalyzers(values);
		writeStoredItem(
			LAYOUT_DETAIL_STATS_ANALYZERS_STORAGE_KEY,
			JSON.stringify(this.layoutDetailStatsAnalyzers)
		);
	}

	setTypingPracticeDisplayOption<Option extends keyof TypingPracticeDisplayOptions>(
		option: Option,
		value: TypingPracticeDisplayOptions[Option]
	) {
		trackGoatCounterEvent(goatcounterPracticeSettingEvent(option));
		const next = { ...this.typingPracticeDisplayOptions, [option]: value };
		this.typingPracticeDisplayOptions = next;
		writeStoredItem(
			TYPING_PRACTICE_DISPLAY_OPTIONS_STORAGE_KEY,
			serializeTypingPracticeDisplayOptions(next)
		);
	}

	setTypingPracticeLessonSettings(settings: TypingPracticeLessonSettings) {
		this.typingPracticeLessonSettings = settings;
		writeStoredItem(
			TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY,
			serializeTypingPracticeLessonSettings(settings)
		);
	}

	setTypingPracticeLevelMap(levelMap: TypingPracticeLevelMap) {
		const next = normalizeTypingPracticeLevelMap(levelMap);
		this.typingPracticeLevelMap = next;
		if (isDefaultTypingPracticeLevelMap(next)) {
			removeStoredItem(TYPING_PRACTICE_LEVELS_STORAGE_KEY);
		} else {
			writeStoredItem(TYPING_PRACTICE_LEVELS_STORAGE_KEY, serializeTypingPracticeLevelMap(next));
		}
	}

	setLayoutTestAreaDisplayOption(option: keyof LayoutTestAreaDisplayOptions, value: boolean) {
		const next = { ...this.layoutTestAreaDisplayOptions, [option]: value };
		this.layoutTestAreaDisplayOptions = next;
		writeStoredItem(
			LAYOUT_TEST_AREA_DISPLAY_OPTIONS_STORAGE_KEY,
			serializeLayoutTestAreaDisplayOptions(next)
		);
	}
}

export const uiPrefs = new UiPrefs();
