<script lang="ts">
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import LayoutExpandedView from '$lib/components/LayoutExpandedView.svelte';
	import { isRouterNotReadyError } from '$lib/filterNavigation';
	import { filterStore } from '$lib/filterStore.svelte';
	import { decodeLayoutDetail } from '$lib/layoutDetails';
	import {
		layoutDetailPageHrefWithLessonOverrides,
		LAYOUT_DETAIL_ANGLEMOD_PARAM,
		LAYOUT_DETAIL_TAB_PARAM,
		parseLayoutDetailAnglemod,
		parseLayoutDetailSection,
		type LayoutDetailSection
	} from '$lib/layoutDetailTabs';
	import { layoutDetailsStore } from '$lib/layoutDetailsStore.svelte';
	import { uiPrefs } from '$lib/uiPrefs.svelte';
	import {
		readPracticeKeyModificationsFromSearchParams,
		type PracticeKeyModificationsUrlState
	} from '$lib/typingPracticeKeySwaps';
	import {
		normalizeTypingPracticeLessonSettings,
		readStoredTypingPracticeLessonSettings,
		resolveTypingPracticeLessonSettings,
		typingPracticeLessonOverridesForSettings,
		typingPracticeLessonOverridesFromSearchParams,
		type TypingPracticeLessonSettings
	} from '$lib/typingPracticeText';
	import { onDestroy, untrack } from 'svelte';

	const { data } = $props();
	const detail = $derived(data.detail ? decodeLayoutDetail(data.detail, data.layoutName) : null);
	const layout = $derived(detail?.layout);
	const activeSection = $derived(
		parseLayoutDetailSection(page.url.searchParams.get(LAYOUT_DETAIL_TAB_PARAM))
	);

	const storedPracticeLesson = $derived(
		uiPrefs.hydrated
			? uiPrefs.typingPracticeLessonSettings
			: readStoredTypingPracticeLessonSettings()
	);
	const practiceLesson = $derived(
		resolveTypingPracticeLessonSettings(
			storedPracticeLesson,
			typingPracticeLessonOverridesFromSearchParams(page.url.searchParams)
		)
	);
	let practiceKeyModifications = $state<PracticeKeyModificationsUrlState>(
		untrack(() => readPracticeKeyModificationsFromSearchParams(page.url.searchParams))
	);
	let anglemodTransformActive = $state<boolean>(
		untrack(() =>
			parseLayoutDetailAnglemod(page.url.searchParams.get(LAYOUT_DETAIL_ANGLEMOD_PARAM))
		)
	);
	let disabledMappingIds = $state<string[]>([]);
	let pendingUrlRetry: ReturnType<typeof setTimeout> | null = null;
	let latestUrlSync: { mods: PracticeKeyModificationsUrlState; anglemod: boolean } | null = null;

	onDestroy(() => {
		if (pendingUrlRetry !== null) {
			clearTimeout(pendingUrlRetry);
			pendingUrlRetry = null;
		}
	});

	filterStore.enterLayoutDetailRoute();

	afterNavigate(({ from }) => {
		latestUrlSync = null;
		if (from?.params?.name && from.params.name !== data.layoutName) {
			disabledMappingIds = [];
		}
		const pathname = resolve('/layouts/[name]', { name: data.layoutName });
		const lessonOverrides = typingPracticeLessonOverridesFromSearchParams(page.url.searchParams);
		const modifications = readPracticeKeyModificationsFromSearchParams(page.url.searchParams);
		const anglemod = parseLayoutDetailAnglemod(
			page.url.searchParams.get(LAYOUT_DETAIL_ANGLEMOD_PARAM)
		);
		practiceKeyModifications = modifications;
		anglemodTransformActive = anglemod;
		const canonicalHref = detail
			? layoutDetailPageHrefWithLessonOverrides(
					pathname,
					parseLayoutDetailSection(page.url.searchParams.get(LAYOUT_DETAIL_TAB_PARAM)),
					lessonOverrides,
					modifications,
					anglemod
				)
			: pathname;
		const currentHref =
			typeof window !== 'undefined'
				? `${window.location.pathname}${window.location.search}`
				: `${page.url.pathname}${page.url.search}`;
		if (currentHref === canonicalHref) return;
		// canonicalHref starts with route-aware resolve(); the helper appends canonical detail state.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(canonicalHref, page.state);
	});

	function setActiveSection(section: LayoutDetailSection) {
		if (section === activeSection) return;
		// The route is resolved before layoutDetailPageHref appends its canonical tab query.
		/* eslint-disable svelte/no-navigation-without-resolve */
		void goto(
			layoutDetailPageHrefWithLessonOverrides(
				resolve('/layouts/[name]', { name: data.layoutName }),
				section,
				typingPracticeLessonOverridesFromSearchParams(page.url.searchParams),
				practiceKeyModifications,
				anglemodTransformActive
			),
			{
				replaceState: true,
				noScroll: true,
				keepFocus: true
			}
		);
		/* eslint-enable svelte/no-navigation-without-resolve */
	}

	function setPracticeLesson(lesson: TypingPracticeLessonSettings) {
		const next = normalizeTypingPracticeLessonSettings(lesson);
		uiPrefs.setTypingPracticeLessonSettings(next);
		// The route is resolved before layoutDetailPageHref appends its canonical query.
		/* eslint-disable svelte/no-navigation-without-resolve */
		void goto(
			layoutDetailPageHrefWithLessonOverrides(
				resolve('/layouts/[name]', { name: data.layoutName }),
				activeSection,
				typingPracticeLessonOverridesForSettings(next),
				practiceKeyModifications,
				anglemodTransformActive
			),
			{
				replaceState: true,
				noScroll: true
			}
		);
		/* eslint-enable svelte/no-navigation-without-resolve */
	}

	function syncDetailQueryState(nextMods: PracticeKeyModificationsUrlState, nextAnglemod: boolean) {
		practiceKeyModifications = nextMods;
		anglemodTransformActive = nextAnglemod;
		latestUrlSync = { mods: nextMods, anglemod: nextAnglemod };
		const canonicalHref = layoutDetailPageHrefWithLessonOverrides(
			resolve('/layouts/[name]', { name: data.layoutName }),
			activeSection,
			typingPracticeLessonOverridesFromSearchParams(page.url.searchParams),
			nextMods,
			nextAnglemod
		);
		const currentHref =
			typeof window !== 'undefined'
				? `${window.location.pathname}${window.location.search}`
				: `${page.url.pathname}${page.url.search}`;
		if (currentHref === canonicalHref) return;
		try {
			// canonicalHref starts with route-aware resolve(); the helper appends canonical detail state.
			// eslint-disable-next-line svelte/no-navigation-without-resolve
			replaceState(canonicalHref, page.state);
		} catch (error) {
			if (!isRouterNotReadyError(error)) throw error;
			if (pendingUrlRetry !== null) return;
			pendingUrlRetry = setTimeout(() => {
				pendingUrlRetry = null;
				if (latestUrlSync) {
					syncDetailQueryState(latestUrlSync.mods, latestUrlSync.anglemod);
				}
			}, 0);
		}
	}

	function setPracticeKeyModifications(next: PracticeKeyModificationsUrlState) {
		syncDetailQueryState(next, anglemodTransformActive);
	}

	function setAnglemodTransformActive(active: boolean) {
		syncDetailQueryState(practiceKeyModifications, active);
	}

	$effect(() => {
		const compact = data.detail;
		const expectedName = data.layoutName;
		if (compact) untrack(() => layoutDetailsStore.hydrate(compact, expectedName));
	});
</script>

<svelte:head>
	<title>{layout ? `${layout.name} · Emulayout` : 'Layout not found · Emulayout'}</title>
</svelte:head>

{#if detail}
	{#key data.layoutName}
		<LayoutExpandedView
			layout={detail.layout}
			authorName={detail.authorName}
			likeCount={detail.likeCount}
			detailStats={detail.stats}
			inputProfile={detail.inputProfile}
			{disabledMappingIds}
			onDisabledMappingIdsChange={(ids) => (disabledMappingIds = ids)}
			{activeSection}
			onActiveSectionChange={setActiveSection}
			{practiceLesson}
			onPracticeLessonChange={setPracticeLesson}
			{practiceKeyModifications}
			onPracticeKeyModificationsChange={setPracticeKeyModifications}
			{anglemodTransformActive}
			onAnglemodTransformChange={setAnglemodTransformActive}
		/>
	{/key}
{:else}
	<section class="layout-not-found" aria-labelledby="layout-not-found-title">
		<h2 id="layout-not-found-title">Layout not found</h2>
		<p>No layout named “{data.layoutName}” is in the current catalog.</p>
		<a href={resolve('/')}>Back to layouts</a>
	</section>
{/if}

<style>
	.layout-not-found {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
		max-width: 32rem;
		padding: 1.5rem 0.25rem;
		color: var(--text-secondary);
	}

	.layout-not-found h2,
	.layout-not-found p {
		margin: 0;
	}

	.layout-not-found h2 {
		color: var(--text-primary);
		font-size: 1.25rem;
	}

	.layout-not-found a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
