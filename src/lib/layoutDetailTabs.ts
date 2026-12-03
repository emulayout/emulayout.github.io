import {
	writePracticeKeyModificationsParams,
	type PracticeKeyModificationsUrlState
} from '$lib/typingPracticeKeySwaps';
import {
	writeTypingPracticeLessonOverrideParams,
	writeTypingPracticeLessonParams,
	type TypingPracticeLessonSettings,
	type TypingPracticeLessonUrlOverrides
} from '$lib/typingPracticeText';

export const LAYOUT_DETAIL_TAB_PARAM = 'tab';
export const DEFAULT_LAYOUT_DETAIL_SECTION = 'practice';
export const LAYOUT_DETAIL_ANGLEMOD_PARAM = 'anglemod';

export type LayoutDetailSection = 'practice' | 'test' | 'feel' | 'stats';

export function parseLayoutDetailAnglemod(value: string | null | undefined): boolean {
	return value === '1';
}

export function parseLayoutDetailSection(value: string | null | undefined): LayoutDetailSection {
	return value === 'test' || value === 'feel' || value === 'stats'
		? value
		: DEFAULT_LAYOUT_DETAIL_SECTION;
}

/** Creator has no Stats tab; invalid or `stats` values fall back to Typing practice. */
export function parseCreatorDetailSection(
	value: string | null | undefined
): Exclude<LayoutDetailSection, 'stats'> {
	const section = parseLayoutDetailSection(value);
	return section === 'stats' ? DEFAULT_LAYOUT_DETAIL_SECTION : section;
}

/** Build the canonical page URL from the layout-detail state that is safe to share. */
export function layoutDetailPageHref(
	pathname: string,
	section: LayoutDetailSection = DEFAULT_LAYOUT_DETAIL_SECTION,
	practiceLesson?: Partial<TypingPracticeLessonSettings> | null,
	practiceModifications?: PracticeKeyModificationsUrlState | null,
	anglemod = false
): string {
	const params = new URLSearchParams([[LAYOUT_DETAIL_TAB_PARAM, section]]);
	writeTypingPracticeLessonParams(params, practiceLesson);
	writePracticeKeyModificationsParams(params, practiceModifications);
	if (anglemod) params.set(LAYOUT_DETAIL_ANGLEMOD_PARAM, '1');
	return `${pathname}?${params}`;
}

/** Build a detail URL while retaining which lesson fields were explicitly supplied. */
export function layoutDetailPageHrefWithLessonOverrides(
	pathname: string,
	section: LayoutDetailSection,
	overrides: TypingPracticeLessonUrlOverrides,
	practiceModifications?: PracticeKeyModificationsUrlState | null,
	anglemod = false
): string {
	const params = new URLSearchParams([[LAYOUT_DETAIL_TAB_PARAM, section]]);
	writeTypingPracticeLessonOverrideParams(params, overrides);
	writePracticeKeyModificationsParams(params, practiceModifications);
	if (anglemod) params.set(LAYOUT_DETAIL_ANGLEMOD_PARAM, '1');
	return `${pathname}?${params}`;
}
