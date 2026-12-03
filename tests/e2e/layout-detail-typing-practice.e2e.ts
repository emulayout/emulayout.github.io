import { expect, test } from './fixtures/test';
import { LAYOUT_DETAIL_VERSION } from '../../src/lib/layoutDetails';
import { TYPING_PRACTICE_DISPLAY_OPTIONS_STORAGE_KEY } from '../../src/lib/typingPracticePrefs';
import { TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY } from '../../src/lib/typingPracticeText';
import { adaptivePreview, repeatKey, vylet } from './fixtures/catalog-data';

test.use({ catalogVariant: 'core' });

test('focuses typing practice and Escape starts a different lesson', async ({ page }) => {
	await page.goto('/layouts/QWERTY');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	await expect(practicePanel.getByRole('radiogroup', { name: 'Typing mode' })).toHaveCount(0);
	await expect(practicePanel.getByRole('textbox', { name: 'Type freely' })).toHaveCount(0);
	await expect(practiceWords).toHaveCount(10);
	await expect(practiceInput).toBeFocused();
	await expect(practiceInput).toHaveAttribute('type', 'text');
	await expect(practicePanel.getByLabel('Practice words')).toHaveCSS('font-size', '24px');
	await expect(practicePanel.locator('.layout-test-area')).toHaveCSS('height', '56px');
	const initialWords = await practiceWords.allTextContents();
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.evaluate(() => navigator.clipboard.writeText('blocked paste'));
	await practiceInput.press('ControlOrMeta+V');
	await expect(practiceInput).toHaveValue('');
	await practiceInput.press('Enter');
	await expect(practiceInput).toHaveValue('');
	await expect(practicePanel.getByLabel('Elapsed time: 00:00')).toHaveText('00:00');

	await page.keyboard.type(initialWords[0]![0]!);
	await expect
		.poll(async () => practicePanel.getByLabel(/^Elapsed time:/).getAttribute('aria-label'), {
			timeout: 2500
		})
		.not.toBe('Elapsed time: 00:00');

	await page.keyboard.press('Escape');
	await expect(practiceInput).toBeFocused();
	await expect(practiceInput).toHaveValue('');
	await expect(practicePanel.getByLabel('0 of 10 words complete')).toHaveText('0/10');
	await expect(practicePanel.getByLabel('Elapsed time: 00:00')).toHaveText('00:00');
	await expect(practicePanel.getByLabel('Typing practice results')).toHaveCount(0);
	await expect(practiceWords).toHaveCount(10);
	const replacementWords = await practiceWords.allTextContents();
	expect(replacementWords.some((word) => initialWords.includes(word))).toBe(false);
});

test('uses URL-backed custom practice text until it is cleared', async ({ page }) => {
	const wordPoolRequests: string[] = [];
	page.on('request', (request) => {
		if (new URL(request.url()).pathname === '/languages/english1k.json') {
			wordPoolRequests.push(request.url());
		}
	});

	await page.goto('/layouts/QWERTY?text=hello%20hello%20world');
	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	await expect(practiceWords).toHaveCount(3);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=hello+hello+world');
	await expect(practiceWords).toHaveText(['hello', 'hello', 'world']);
	expect(wordPoolRequests).toHaveLength(0);
	const settingsButton = practicePanel.getByRole('button', { name: 'Practice lesson settings' });
	await expect(settingsButton).toBeVisible();

	await practiceInput.press('h');
	await page.keyboard.press('Escape');
	await expect(practiceWords).toHaveText(['hello', 'hello', 'world']);
	await expect(practiceInput).toHaveValue('');
	await expect(practicePanel.getByLabel('0 of 3 words complete')).toHaveText('0/3');
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=hello+hello+world');

	await page.getByRole('tab', { name: 'Stats' }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=stats&text=hello+hello+world');
	await page.getByRole('tab', { name: 'Typing practice' }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=hello+hello+world');

	await settingsButton.click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await dialog.getByRole('button', { name: 'Reset' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&special=0&words=10');
	await expect(practiceWords).toHaveCount(10);

	const randomWords = await practiceWords.allTextContents();
	await settingsButton.click();
	await expect(dialog.getByRole('radio', { name: 'Random words' })).toBeChecked();
	await expect(dialog.getByRole('button', { name: 'Reset' })).toBeDisabled();
	await dialog.getByRole('radio', { name: 'Custom text' }).check();
	const customTextField = dialog.getByRole('textbox', { name: 'Practice text' });
	await expect(customTextField).toHaveValue(randomWords.join(' '));
	await expect(customTextField).toBeFocused();
	await expect
		.poll(() =>
			customTextField.evaluate((field: HTMLTextAreaElement) => ({
				start: field.selectionStart,
				end: field.selectionEnd,
				length: field.value.length
			}))
		)
		.toEqual({ start: 0, end: randomWords.join(' ').length, length: randomWords.join(' ').length });
	await customTextField.fill('custom text source');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=custom+text+source');
	await expect(practiceWords).toHaveText(['custom', 'text', 'source']);
	await expect(dialog).toHaveCount(0);
});

test('persists menu-chosen lesson settings and treats URL params as temporary', async ({
	page
}) => {
	await page.goto('/layouts/QWERTY');
	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	await expect(practiceWords).toHaveCount(10);

	const settingsButton = practicePanel.getByRole('button', { name: 'Practice lesson settings' });
	await settingsButton.click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await expect(dialog.getByRole('radio', { name: 'Random words' })).toBeChecked();
	await dialog.getByRole('radio', { name: '25' }).click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&special=0&words=25');
	await expect(practiceWords).toHaveCount(25);
	await expect(practicePanel.getByLabel('0 of 25 words complete')).toHaveText('0/25');

	const stored = await page.evaluate(
		(key) => localStorage.getItem(key),
		TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY
	);
	expect(stored).toContain('"wordCount":25');

	await page.goto('/layouts/Colemak-DH');
	const otherPanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	await expect(otherPanel.locator('[data-practice-word]')).toHaveCount(25);
	await expect(page).toHaveURL('/layouts/Colemak-DH?tab=practice');
	await page.getByRole('tab', { name: 'Layout feel' }).click();
	const feelPanel = page.getByRole('tabpanel', { name: 'Layout feel' });
	await expect(feelPanel.locator('[data-practice-word]')).toHaveCount(25);
	await expect(page).toHaveURL('/layouts/Colemak-DH?tab=feel');

	await page.goto('/layouts/QWERTY?words=50');
	await expect(practiceWords).toHaveCount(50);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&words=50');
	const storedAfterUrl = await page.evaluate(
		(key) => localStorage.getItem(key),
		TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY
	);
	expect(storedAfterUrl).toContain('"wordCount":25');

	await page.goto('/layouts/QWERTY?words=10');
	await expect(practiceWords).toHaveCount(10);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&words=10');
	const storedAfterDefaultUrl = await page.evaluate(
		(key) => localStorage.getItem(key),
		TYPING_PRACTICE_LESSON_SETTINGS_STORAGE_KEY
	);
	expect(storedAfterDefaultUrl).toContain('"wordCount":25');

	await page.goto('/layouts/QWERTY');
	await expect(practiceWords).toHaveCount(25);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice');

	await page.goto('/layouts/QWERTY?text=hello+world');
	await expect(practiceWords).toHaveText(['hello', 'world']);
	await page.goto('/layouts/QWERTY');
	await expect(practiceWords).toHaveCount(25);
	await expect(practiceWords).not.toHaveText(['hello', 'world']);
});

test('keeps lesson words at full size and only shrinks Accuracy and WPM', async ({ page }) => {
	await page.setViewportSize({ width: 400, height: 900 });
	const longLesson = Array.from({ length: 16 }, (_, index) => `word${index}`).join('+');
	await page.goto(`/layouts/QWERTY?text=${longLesson}`);

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	await practicePanel.getByRole('button', { name: 'Practice lesson settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await dialog.getByRole('radio', { name: 'Colemak Club' }).click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	const lessonPrompt = practicePanel.getByLabel('Practice words');
	await expect(lessonPrompt).toBeVisible();
	await expect(lessonPrompt).toHaveCSS('font-size', '40px');

	await page.goto('/layouts/QWERTY?text=a');
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	await expect(practicePanel.locator('[data-practice-word]')).toHaveText(['a']);
	await practiceInput.fill('a');

	const results = practicePanel.getByLabel('Typing practice results');
	await expect(results).toBeVisible();
	const resultsSize = Number.parseFloat(
		await results.evaluate((el) => getComputedStyle(el).fontSize)
	);
	expect(resultsSize).toBeGreaterThanOrEqual(16);
	expect(resultsSize).toBeLessThan(40);
});

test('keeps Monkeytype Accuracy and WPM at its smaller typing size', async ({ page }) => {
	await page.setViewportSize({ width: 400, height: 900 });
	await page.goto('/layouts/QWERTY?text=a');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	await practicePanel.getByRole('button', { name: 'Practice lesson settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await dialog.getByRole('radio', { name: 'Monkeytype' }).click();
	await dialog.getByRole('button', { name: 'Save' }).click();

	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	await expect(practicePanel.getByLabel('Practice words')).toHaveCSS('font-size', '24px');
	await expect(practiceInput).toHaveCSS('font-size', '24px');
	await practiceInput.fill('a');

	await expect(practicePanel.getByLabel('Typing practice results')).toHaveCSS('font-size', '24px');
});

test('uses Monkeytype sizing, feedback, completed words, and a moving cursor', async ({ page }) => {
	await page.setViewportSize({ width: 480, height: 900 });
	await page.goto(
		'/layouts/QWERTY?text=alpha+bravo+charlie+delta+echo+foxtrot+golf+hotel+india+juliet'
	);

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	const prompt = practicePanel.getByLabel('Practice words');
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	const practiceInputBox = practicePanel.locator('.layout-test-area');
	const settingsButton = practicePanel.getByRole('button', { name: 'Practice lesson settings' });
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	const testStyle = dialog.getByRole('radiogroup', { name: 'Test style' });
	const colemakClub = testStyle.getByRole('radio', { name: 'Colemak Club' });
	const monkeytype = testStyle.getByRole('radio', { name: 'Monkeytype' });

	await expect(practicePanel.getByRole('radiogroup', { name: 'Test style' })).toHaveCount(0);
	await settingsButton.click();
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	expect(
		(await testStyle.getByRole('radio').allTextContents()).map((label) => label.trim())
	).toEqual(['Monkeytype', 'Colemak Club']);
	await expect(monkeytype).toBeChecked();
	await colemakClub.click();
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(prompt).toHaveCSS('flex-wrap', 'wrap');
	await expect(prompt).toHaveCSS('font-size', '24px');
	await expect(practiceInput).toHaveCSS('font-size', '24px');
	await expect(practiceInputBox).toHaveCSS('height', '56px');

	await settingsButton.click();
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await expect(monkeytype).toBeChecked();
	await colemakClub.click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(prompt).toHaveCSS('flex-wrap', 'nowrap');
	await expect(prompt).toHaveCSS('font-size', '40px');
	await expect(practiceInput).toHaveCSS('font-size', '40px');
	await expect(practiceInputBox).toHaveCSS('height', '72px');

	await practiceInput.fill('alpha');
	await practiceInput.press('Space');
	await expect(practiceInput).toHaveValue('');
	await expect(practiceWords).toHaveCount(9);
	expect(await practiceWords.allTextContents()).not.toContain('alpha');

	await settingsButton.click();
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await expect(colemakClub).toBeChecked();
	await monkeytype.click();
	await expect(practiceWords).toHaveCount(9);
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(practiceWords).toHaveCount(10);
	const completedWord = practiceWords.filter({ hasText: 'alpha' });
	await expect(completedWord).toHaveAttribute('data-completed-word', 'true');
	await expect(prompt).toHaveCSS('flex-wrap', 'wrap');
	await expect(prompt).toHaveCSS('font-size', '24px');
	await expect(practiceInput).toHaveCSS('font-size', '24px');
	await expect(practiceInputBox).toHaveCSS('height', '56px');
	const monkeytypeColors = await prompt.evaluate((element) => {
		const resolveColor = (property: string) => {
			const probe = document.createElement('span');
			probe.style.color = `var(${property})`;
			element.append(probe);
			const color = getComputedStyle(probe).color;
			probe.remove();
			return color;
		};
		return {
			pending: resolveColor('--typing-practice-monkeytype-pending'),
			correct: resolveColor('--typing-practice-monkeytype-correct'),
			incorrect: resolveColor('--typing-practice-monkeytype-incorrect')
		};
	});
	await expect(completedWord).toHaveCSS('color', monkeytypeColors.correct);
	const firstLineGap = await practiceWords.evaluateAll((words) => {
		const first = words[0]!.getBoundingClientRect();
		const second = words[1]!.getBoundingClientRect();
		return second.left - first.right;
	});
	expect(firstLineGap).toBeGreaterThan(8);
	expect(firstLineGap).toBeLessThan(20);
	let cursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(cursor).toHaveText('b');
	await expect(cursor).toHaveAttribute('data-cursor-position', 'before-character');
	await expect(cursor).toHaveCSS('color', monkeytypeColors.pending);
	expect(
		await cursor.evaluate((element) => {
			const style = getComputedStyle(element, '::before');
			return {
				content: style.content,
				visible: Number.parseFloat(style.width) > 0 && style.backgroundColor !== 'rgba(0, 0, 0, 0)'
			};
		})
	).toEqual({ content: '""', visible: true });
	await practiceInput.fill('b');
	cursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(cursor).toHaveText('r');
	await expect(
		practiceWords.filter({ hasText: 'bravo' }).locator('[data-character-status="correct"]')
	).toHaveCSS('color', monkeytypeColors.correct);
	await practiceInput.fill('brx');
	await expect(
		practiceWords.filter({ hasText: 'bravo' }).locator('[data-character-status="incorrect"]')
	).toHaveCSS('color', monkeytypeColors.incorrect);
	cursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(cursor).toHaveText('v');
	await practiceInput.fill('bravo');
	cursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(cursor).toHaveText('bravo');
	await expect(cursor).toHaveAttribute('data-cursor-position', 'after-word');
	await practiceInput.press('Space');
	cursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(cursor).toHaveText('c');
	await practiceInput.fill('');
	const promptWordTops = await practiceWords.evaluateAll((elements) =>
		elements.map((element) => Math.round(element.getBoundingClientRect().top))
	);
	expect(new Set(promptWordTops).size).toBeGreaterThan(1);
	await expect(practiceInput).toHaveValue('');

	const stored = await page.evaluate(
		(key) => localStorage.getItem(key),
		TYPING_PRACTICE_DISPLAY_OPTIONS_STORAGE_KEY
	);
	expect(stored).toContain('"testStyle":"monkeytype"');

	await page.reload();
	await settingsButton.click();
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await expect(monkeytype).toBeChecked();
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(prompt).toHaveCSS('flex-wrap', 'wrap');
	await page.getByRole('tab', { name: 'Layout feel' }).click();
	const feelPanel = page.getByRole('tabpanel', { name: 'Layout feel' });
	await expect(feelPanel.getByRole('radiogroup', { name: 'Test style' })).toHaveCount(0);
	await feelPanel.getByRole('button', { name: 'Layout feel lesson settings' }).click();
	await expect(dialog.getByRole('radiogroup', { name: 'Test style' })).toHaveCount(0);
});

test('balances random lessons toward words matching the active special keys', async ({ page }) => {
	await page.route('**/layout-details/*.json', async (route) => {
		await route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: vylet,
				authorName: 'acas',
				likeCount: 0,
				supplemental: {
					format: 'spark/1',
					layout: {
						keys: [],
						magic: { magic_keys: [{ key: '*', rules: [{ after: 'c', emit: 'k' }] }] }
					}
				},
				stats: {}
			}
		});
	});
	await page.route('**/languages/english1k.json', async (route) => {
		await route.fulfill({
			json: {
				name: 'special-words-test',
				words: [
					'luck',
					'sick',
					'rock',
					'kick',
					'deck',
					'dock',
					'cost',
					'rest',
					'mind',
					'gold',
					'tree',
					'fish'
				]
			}
		});
	});
	await page.goto('/layouts/vylet?special=100');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	await expect(page).toHaveURL('/layouts/vylet?tab=practice&special=100');
	await expect(practiceWords).toHaveCount(10);
	expect((await practiceWords.allTextContents()).every((word) => word.includes('ck'))).toBe(true);

	const settingsButton = practicePanel.getByRole('button', { name: 'Practice lesson settings' });
	await settingsButton.click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	const balanceSlider = dialog.getByRole('slider', {
		name: 'Words with remappings'
	});
	await expect(dialog.getByRole('radio', { name: 'Random words' })).toBeChecked();
	await dialog.getByRole('tab', { name: 'Special mappings', exact: true }).click();
	await expect(balanceSlider).toHaveValue('100');
	await expect(dialog.getByRole('button', { name: 'Reset' })).toBeEnabled();
	await expect(dialog.getByText('6 of 12 words match the active remappings.')).toBeVisible();

	await balanceSlider.fill('0');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL('/layouts/vylet?tab=practice&special=0&words=10');
	await expect(dialog).toHaveCount(0);

	await settingsButton.click();
	await expect(dialog.getByRole('button', { name: 'Reset' })).toBeDisabled();
	await dialog.getByRole('tab', { name: 'Special mappings', exact: true }).click();
	await balanceSlider.fill('100');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL('/layouts/vylet?tab=practice&special=100&words=10');
	expect((await practiceWords.allTextContents()).every((word) => word.includes('ck'))).toBe(true);

	// Disabling the only Magic mapping empties the candidate set, so the
	// untouched lesson regenerates from ordinary random words.
	await practicePanel
		.locator('.layout-keyboard-workspace-mappings')
		.getByRole('checkbox', { name: 'Magic key mappings' })
		.uncheck();
	await expect
		.poll(async () => (await practiceWords.allTextContents()).some((word) => !word.includes('ck')))
		.toBe(true);
});

test('loads the word pool only after Typing practice opens', async ({ page }) => {
	const wordPoolRequests: string[] = [];
	let releaseWordPool!: () => void;
	const wordPoolGate = new Promise<void>((resolve) => {
		releaseWordPool = resolve;
	});
	await page.route('**/languages/english1k.json', async (route) => {
		await wordPoolGate;
		await route.continue();
	});
	page.on('request', (request) => {
		if (new URL(request.url()).pathname === '/languages/english1k.json') {
			wordPoolRequests.push(request.url());
		}
	});

	await page.goto('/layouts/QWERTY?tab=stats');
	await expect(page.getByRole('tabpanel', { name: 'Stats' })).toBeVisible();
	expect(wordPoolRequests).toHaveLength(0);

	await page.getByRole('tab', { name: 'Typing practice' }).click();
	const loadingMessage = page.getByText('Loading...', { exact: true });
	await expect(loadingMessage).toBeVisible();
	await expect(loadingMessage).toHaveCSS('font-size', '40px');
	await expect(loadingMessage).toHaveCSS('font-weight', '600');
	await expect(loadingMessage).toHaveCSS('line-height', '48px');
	releaseWordPool();
	await expect(
		page.getByRole('tabpanel', { name: 'Typing practice' }).locator('[data-practice-word]')
	).toHaveCount(10);
	expect(wordPoolRequests).toHaveLength(1);
});

test('offers responsive next-key and home-key keyboard guidance', async ({ page }) => {
	await page.goto('/layouts/QWERTY');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	await expect(practiceWords).toHaveCount(10);
	const targetWord = (await practiceWords.first().textContent())!;
	const nextCharacter = Array.from(targetWord)[0]!;
	const keyboardPreview = practicePanel.getByRole('img', { name: 'QWERTY keyboard preview' });
	const keyboardMain = practicePanel.locator('.layout-keyboard-workspace-main');
	const keyboardCluster = practicePanel.locator('.layout-keyboard-workspace-cluster');
	const keyboardOptions = practicePanel.getByRole('group', { name: 'Keyboard options' });
	const inputLayoutControl = practicePanel.getByRole('button', {
		name: 'Input layout: QWERTY (ANSI)'
	});
	const nextKeyToggle = keyboardOptions.getByRole('switch', { name: 'Highlight next key' });
	const homeKeyToggle = keyboardOptions.getByRole('switch', { name: 'Color home keys' });
	await expect(keyboardOptions.getByRole('switch', { name: 'Show special keys' })).toHaveCount(0);
	await expect(nextKeyToggle).not.toBeChecked();
	await expect(homeKeyToggle).toBeChecked();
	await expect(keyboardPreview.locator('[data-key-next="true"]')).toHaveCount(0);

	await nextKeyToggle.check();
	const nextKey = keyboardPreview.locator(`[data-key-char="${nextCharacter}"]`);
	await expect(nextKey).toHaveAttribute('data-key-next', 'true');
	await expect(keyboardPreview.locator('[data-key-next="true"]')).toHaveCount(1);

	const wrongCharacter = nextCharacter === 'x' ? 'z' : 'x';
	await practicePanel.getByRole('textbox', { name: 'Typing practice input' }).press(wrongCharacter);
	await expect(keyboardPreview.locator('[data-key-next="true"]')).toHaveCount(0);
	await page.keyboard.press('Backspace');
	await expect(nextKey).toHaveAttribute('data-key-next', 'true');

	const homeRow = keyboardPreview.locator('[data-keyboard-row="1"]');
	await expect(homeRow.locator('[data-key-home="true"]')).toHaveCount(8);
	await expect(homeRow.locator('[data-key-char="g"]')).not.toHaveAttribute('data-key-home', 'true');
	await expect(homeRow.locator('[data-key-char="h"]')).not.toHaveAttribute('data-key-home', 'true');
	await expect(
		keyboardPreview.locator('[data-keyboard-row="0"] [data-key-home="true"]')
	).toHaveCount(0);

	await expect(keyboardOptions).toHaveCSS('display', 'grid');
	await expect(keyboardOptions).toHaveCSS('grid-auto-flow', 'row');
	const [wideMainBox, wideClusterBox, wideKeyboardBox, wideOptionsBox, wideInputLayoutBox] =
		await Promise.all([
			keyboardMain.boundingBox(),
			keyboardCluster.boundingBox(),
			keyboardPreview.boundingBox(),
			keyboardOptions.boundingBox(),
			inputLayoutControl.boundingBox()
		]);
	expect(wideMainBox).not.toBeNull();
	expect(wideClusterBox).not.toBeNull();
	expect(wideKeyboardBox).not.toBeNull();
	expect(wideOptionsBox).not.toBeNull();
	expect(wideInputLayoutBox).not.toBeNull();
	expect(wideClusterBox!.x + wideClusterBox!.width / 2).toBeCloseTo(
		wideMainBox!.x + wideMainBox!.width / 2,
		0
	);
	expect(wideOptionsBox!.x).toBeCloseTo(wideClusterBox!.x, 0);
	expect(wideOptionsBox!.y).toBeGreaterThanOrEqual(wideKeyboardBox!.y + wideKeyboardBox!.height);
	expect(wideInputLayoutBox!.x).toBeCloseTo(wideKeyboardBox!.x, 0);
	expect(wideInputLayoutBox!.y + wideInputLayoutBox!.height).toBeLessThanOrEqual(
		wideKeyboardBox!.y
	);
	const firstKeyboardKeyBox = await keyboardPreview
		.locator('[data-key-char]')
		.first()
		.boundingBox();
	expect(firstKeyboardKeyBox).not.toBeNull();
	expect(firstKeyboardKeyBox!.x).toBeCloseTo(wideKeyboardBox!.x, 0);

	await page.setViewportSize({ width: 700, height: 900 });
	const [narrowKeyboardBox, narrowOptionsBox] = await Promise.all([
		keyboardPreview.boundingBox(),
		keyboardOptions.boundingBox()
	]);
	expect(narrowKeyboardBox).not.toBeNull();
	expect(narrowOptionsBox).not.toBeNull();
	expect(narrowOptionsBox!.y).toBeGreaterThanOrEqual(
		narrowKeyboardBox!.y + narrowKeyboardBox!.height
	);
	expect(
		await page.evaluate(
			(key) => localStorage.getItem(key),
			TYPING_PRACTICE_DISPLAY_OPTIONS_STORAGE_KEY
		)
	).not.toBeNull();

	await page.goto('/layouts/Colemak-DH');
	const restoredOptions = page
		.getByRole('tabpanel', { name: 'Typing practice' })
		.getByRole('group', { name: 'Keyboard options' });
	await expect(restoredOptions.getByRole('switch', { name: 'Highlight next key' })).toBeChecked();
	await expect(restoredOptions.getByRole('switch', { name: 'Color home keys' })).toBeChecked();
});

test('composes next-key guidance with home-key styling', async ({ page }) => {
	await page.goto('/layouts/QWERTY?text=a');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const keyboardPreview = practicePanel.getByRole('img', { name: 'QWERTY keyboard preview' });
	const aKey = keyboardPreview.locator('[data-key-char="a"]');
	await expect(aKey).toHaveAttribute('data-key-home', 'true');
	const homeStyle = await aKey.evaluate((element) => {
		const style = getComputedStyle(element);
		return {
			backgroundImage: style.backgroundImage,
			borderColor: style.borderColor,
			boxShadow: style.boxShadow
		};
	});

	await practicePanel.getByRole('switch', { name: 'Highlight next key' }).check();
	await expect(aKey).toHaveAttribute('data-key-next', 'true');
	await expect(aKey).toHaveCSS('outline-style', 'solid');
	expect(
		await aKey.evaluate((element) => {
			const style = getComputedStyle(element);
			return {
				backgroundImage: style.backgroundImage,
				borderColor: style.borderColor,
				boxShadow: style.boxShadow
			};
		})
	).toEqual(homeStyle);
});

test('places special mappings without clipping the typing-practice keyboard', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('keyboardGeometry', 'column-stagger'));
	await page.setViewportSize({ width: 1600, height: 900 });
	await page.route('**/layout-details/*.json', async (route) => {
		await route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: adaptivePreview,
				authorName: 'acas',
				likeCount: 0,
				supplemental: {
					format: 'spark/1',
					layout: {
						keys: [],
						magic: {
							adaptive_swaps: [
								{ trigger: 'l', swap: ['y', 'j'] },
								{ trigger: 'l', swap: ['h', 'k'] },
								{ trigger: 'n', swap: ['y', 'r'] }
							]
						}
					}
				},
				stats: {}
			}
		});
	});
	await page.goto('/layouts/adaptive-preview?text=lj');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const keyboardMain = practicePanel.locator('.layout-keyboard-workspace-main');
	const keyboardLayout = practicePanel.locator('.layout-keyboard-workspace');
	const keyboardCluster = practicePanel.locator('.layout-keyboard-workspace-cluster');
	const mappings = practicePanel.locator('.layout-keyboard-workspace-mappings');
	const keyboardPreview = practicePanel.getByRole('img', {
		name: 'adaptive-preview keyboard preview'
	});
	const keyboardOptions = practicePanel.getByRole('group', { name: 'Keyboard options' });
	const showSpecialKeys = keyboardOptions.getByRole('switch', { name: 'Show special keys' });
	const showAdaptiveSwaps = keyboardOptions.getByRole('switch', {
		name: 'Show adaptive swaps'
	});
	const onlyRelevantSwaps = keyboardOptions.getByRole('switch', {
		name: 'Only show relevant swaps'
	});
	const underlineAdaptiveGroup = keyboardOptions.getByRole('switch', {
		name: 'Underline adaptive group'
	});
	const showSwapPaths = keyboardOptions.getByRole('switch', { name: 'Show swap paths' });
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	const yKey = keyboardPreview.locator('[data-key-char="y"]');
	const jKey = keyboardPreview.locator('[data-key-char="j"]');
	const hKey = keyboardPreview.locator('[data-key-char="h"]');
	const kKey = keyboardPreview.locator('[data-key-char="k"]');
	const swapPath = keyboardPreview.locator('[data-swap-path="j:y"]');
	await expect(showSpecialKeys).toBeChecked();
	await expect(showAdaptiveSwaps).toBeChecked();
	await expect(onlyRelevantSwaps).not.toBeChecked();
	await expect(underlineAdaptiveGroup).not.toBeChecked();
	await expect(showSwapPaths).not.toBeChecked();
	await expect(mappings.getByRole('checkbox', { name: 'Adaptive swap mappings' })).toBeVisible();
	await expect(practicePanel.locator('[data-adaptive-group="true"]')).toHaveCount(0);

	await underlineAdaptiveGroup.check();
	await expect(
		practicePanel.locator('[data-practice-word]').first().locator('[data-adaptive-group="true"]')
	).toHaveText(['l', 'j']);
	await practicePanel.getByRole('button', { name: 'Practice lesson settings' }).click();
	const practiceDialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await practiceDialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await practiceDialog.getByRole('radio', { name: 'Monkeytype' }).click();
	await practiceDialog.getByRole('button', { name: 'Save' }).click();
	const adaptiveCursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(adaptiveCursor).toHaveText('l');
	await expect(adaptiveCursor).toHaveAttribute('data-adaptive-group', 'true');
	await expect(adaptiveCursor).toHaveCSS('text-decoration-line', 'underline');

	await practiceInput.press('l');
	await expect(yKey).toHaveText('j');
	await expect(jKey).toHaveText('y');
	await expect(hKey).toHaveText('k');
	await expect(kKey).toHaveText('h');
	await page.keyboard.press('Escape');
	await onlyRelevantSwaps.check();
	await practiceInput.press('l');
	await expect(yKey).toHaveText('j');
	await expect(jKey).toHaveText('y');
	await expect(hKey).toHaveText('h');
	await expect(kKey).toHaveText('k');
	await page.keyboard.press('Escape');
	await showSwapPaths.check();
	await showAdaptiveSwaps.uncheck();
	await expect(onlyRelevantSwaps).toHaveCount(0);
	await expect(showSwapPaths).toHaveCount(0);
	await practiceInput.press('l');
	await expect(yKey).toHaveText('y');
	await expect(jKey).toHaveText('j');
	await page.keyboard.press('Escape');
	await showAdaptiveSwaps.check();
	await expect(onlyRelevantSwaps).toBeChecked();
	await expect(showSwapPaths).toBeVisible();
	await expect(showSwapPaths).toBeChecked();
	await practiceInput.press('l');
	await expect(swapPath).toHaveCount(1);
	await page.keyboard.press('Escape');

	await showSpecialKeys.uncheck();
	await expect(mappings).toHaveCount(0);
	await expect(keyboardPreview.locator('[data-key-feedback]')).toHaveCount(0);
	await showSpecialKeys.check();
	await expect(mappings).toBeVisible();
	const [wideKeyboardBox, wideLayoutBox, wideClusterBox, wideMappingsBox, wideKeyBox] =
		await Promise.all([
			keyboardMain.boundingBox(),
			keyboardLayout.boundingBox(),
			keyboardCluster.boundingBox(),
			mappings.boundingBox(),
			yKey.boundingBox()
		]);
	expect(wideKeyboardBox).not.toBeNull();
	expect(wideLayoutBox).not.toBeNull();
	expect(wideClusterBox).not.toBeNull();
	expect(wideMappingsBox).not.toBeNull();
	expect(wideKeyBox).not.toBeNull();
	expect(wideLayoutBox!.x + wideLayoutBox!.width / 2).toBeCloseTo(
		wideKeyboardBox!.x + wideKeyboardBox!.width / 2,
		0
	);
	expect(wideMappingsBox!.width).toBeLessThanOrEqual(315);
	expect(wideMappingsBox!.x).toBeGreaterThanOrEqual(wideClusterBox!.x + wideClusterBox!.width);

	await page.setViewportSize({ width: 1300, height: 900 });
	const [compactMainBox, compactLayoutBox, compactClusterBox, compactMappingsBox] =
		await Promise.all([
			keyboardMain.boundingBox(),
			keyboardLayout.boundingBox(),
			keyboardCluster.boundingBox(),
			mappings.boundingBox()
		]);
	expect(compactMainBox).not.toBeNull();
	expect(compactLayoutBox).not.toBeNull();
	expect(compactClusterBox).not.toBeNull();
	expect(compactMappingsBox).not.toBeNull();
	expect(compactLayoutBox!.x + compactLayoutBox!.width / 2).toBeCloseTo(
		compactMainBox!.x + compactMainBox!.width / 2,
		0
	);
	expect(compactMappingsBox!.x).toBeGreaterThanOrEqual(
		compactClusterBox!.x + compactClusterBox!.width
	);
	expect(compactMappingsBox!.width).toBeGreaterThan(256);
	expect(compactMappingsBox!.width).toBeLessThanOrEqual(315);
	const compactKeyBox = await yKey.boundingBox();
	expect(compactKeyBox).not.toBeNull();
	expect(compactKeyBox!.width).toBeCloseTo(wideKeyBox!.width, 0);
	const compactMappingRows = await mappings
		.locator('.mapping-row')
		.evaluateAll((elements) =>
			elements.slice(0, 2).map((element) => Math.round(element.getBoundingClientRect().top))
		);
	expect(new Set(compactMappingRows).size).toBe(1);
	const documentWidth = await page.evaluate(() => ({
		clientWidth: document.documentElement.clientWidth,
		scrollWidth: document.documentElement.scrollWidth
	}));
	expect(documentWidth.scrollWidth).toBeLessThanOrEqual(documentWidth.clientWidth + 1);

	await page.setViewportSize({ width: 700, height: 900 });
	const [narrowKeyboardBox, narrowLayoutBox, narrowMappingsBox] = await Promise.all([
		keyboardCluster.boundingBox(),
		keyboardLayout.boundingBox(),
		mappings.boundingBox()
	]);
	expect(narrowKeyboardBox).not.toBeNull();
	expect(narrowLayoutBox).not.toBeNull();
	expect(narrowMappingsBox).not.toBeNull();
	expect(narrowMappingsBox!.y).toBeGreaterThanOrEqual(
		narrowKeyboardBox!.y + narrowKeyboardBox!.height
	);
	expect(narrowMappingsBox!.x).toBeCloseTo(narrowLayoutBox!.x, 0);
	expect(narrowMappingsBox!.width).toBeCloseTo(narrowLayoutBox!.width, 0);
	const keyboardOverflow = await keyboardPreview.evaluate((element) => ({
		clientWidth: element.clientWidth,
		scrollWidth: element.scrollWidth
	}));
	expect(keyboardOverflow.scrollWidth).toBeLessThanOrEqual(keyboardOverflow.clientWidth + 1);

	await page.setViewportSize({ width: 468, height: 900 });
	const phoneKeyBox = await yKey.boundingBox();
	expect(phoneKeyBox).not.toBeNull();
	expect(phoneKeyBox!.width).toBeLessThan(wideKeyBox!.width);
	const narrowPageBounds = await page.evaluate(() => {
		const detailColumns = document.querySelector('.detail-columns');
		const keyboardKeys = document.querySelector('.keyboard-preview__keys');
		if (!detailColumns || !keyboardKeys) throw new Error('Expected typing-practice keyboard');
		const columnsBox = detailColumns.getBoundingClientRect();
		const keysBox = keyboardKeys.getBoundingClientRect();
		return {
			documentClientWidth: document.documentElement.clientWidth,
			documentScrollWidth: document.documentElement.scrollWidth,
			columnsRight: columnsBox.right,
			keysRight: keysBox.right
		};
	});
	expect(narrowPageBounds.keysRight).toBeLessThanOrEqual(narrowPageBounds.columnsRight + 1);
	expect(narrowPageBounds.documentScrollWidth).toBeLessThanOrEqual(
		narrowPageBounds.documentClientWidth + 1
	);

	await page.reload();
	const restoredKeyboardOptions = page
		.getByRole('tabpanel', { name: 'Typing practice' })
		.getByRole('group', { name: 'Keyboard options' });
	await expect(
		restoredKeyboardOptions.getByRole('switch', { name: 'Show special keys' })
	).toBeChecked();
	await expect(
		restoredKeyboardOptions.getByRole('switch', { name: 'Show adaptive swaps' })
	).toBeChecked();
	await expect(
		restoredKeyboardOptions.getByRole('switch', { name: 'Only show relevant swaps' })
	).toBeChecked();
	await expect(
		restoredKeyboardOptions.getByRole('switch', { name: 'Underline adaptive group' })
	).toBeChecked();
	await expect(
		restoredKeyboardOptions.getByRole('switch', { name: 'Show swap paths' })
	).toBeChecked();
});

test('underlines enabled Magic groups in typing-practice words', async ({ page }) => {
	await page.route('**/layout-details/*.json', async (route) => {
		await route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: vylet,
				authorName: 'acas',
				likeCount: 0,
				supplemental: {
					format: 'spark/1',
					layout: {
						keys: [],
						magic: {
							magic_keys: [
								{ key: '*', default: { kind: 'repeat' }, rules: [{ after: 'e', emit: 'x' }] }
							]
						}
					}
				},
				stats: {}
			}
		});
	});
	await page.goto('/layouts/vylet?text=explode%20will');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const underlineMagicGroup = practicePanel.getByRole('switch', {
		name: 'Underline magic group'
	});
	const words = practicePanel.locator('[data-practice-word]');
	await expect(underlineMagicGroup).toBeChecked();
	await expect(words.nth(0).locator('[data-magic-group="true"]')).toHaveText(['e', 'x']);
	await expect(words.nth(1).locator('[data-magic-group="true"]')).toHaveText(['l', 'l']);
	await practicePanel.getByRole('button', { name: 'Practice lesson settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await dialog.getByRole('radio', { name: 'Monkeytype' }).click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	const magicCursor = practicePanel.locator('[data-practice-cursor="true"]');
	await expect(magicCursor).toHaveText('e');
	await expect(magicCursor).toHaveAttribute('data-magic-group', 'true');
	await expect(magicCursor).toHaveCSS('text-decoration-line', 'underline');

	await page.reload();
	await expect(underlineMagicGroup).toBeChecked();
	await expect(words.nth(0).locator('[data-magic-group="true"]')).toHaveText(['e', 'x']);
	await expect(words.nth(1).locator('[data-magic-group="true"]')).toHaveText(['l', 'l']);
});

test('colors typing-practice feedback and advances only a completed word', async ({ page }) => {
	await page.goto('/layouts/QWERTY');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	await practicePanel.getByRole('button', { name: 'Practice lesson settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await dialog.getByRole('tab', { name: 'Test style', exact: true }).click();
	await dialog.getByRole('radio', { name: 'Colemak Club' }).click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	const practiceWords = practicePanel.getByLabel('Practice words');
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	await expect(practicePanel.locator('[data-practice-word]')).toHaveCount(10);
	const initialWords = await practicePanel.locator('[data-practice-word]').allTextContents();
	const testCharacterCount = Array.from(initialWords.join(' ')).length;
	let currentWord = practiceWords.locator('[data-current-word="true"]');
	const targetWord = (await currentWord.textContent())!;
	const targetCharacters = Array.from(targetWord);
	const firstTargetCharacter = targetCharacters[0]!;
	const secondTargetCharacter = targetCharacters[1];
	const wrongCharacter = firstTargetCharacter === 'x' ? 'z' : 'x';
	const incorrectInput = `${wrongCharacter}${secondTargetCharacter ?? ''}`;

	await practiceInput.focus();
	await page.keyboard.type(incorrectInput);
	await expect(practiceInput).toHaveValue(incorrectInput);
	await expect(currentWord.locator('[data-character-status="correct"]')).toHaveCount(
		secondTargetCharacter === undefined ? 0 : 1
	);
	await expect(currentWord.locator('[data-character-status="incorrect"]')).toHaveCount(1);
	if (secondTargetCharacter !== undefined) {
		await expect(currentWord.locator('[data-character-status="correct"]')).toHaveCSS(
			'color',
			'rgb(122, 168, 37)'
		);
	}
	await expect(currentWord.locator('[data-character-status="incorrect"]')).toHaveCSS(
		'color',
		'rgb(196, 75, 58)'
	);
	await expect(practiceInput).toHaveCSS('color', 'rgb(196, 75, 58)');
	await expect(practiceInput).toHaveAttribute('aria-invalid', 'true');
	await expect(practicePanel.getByRole('status')).toHaveText(
		'Typing input does not match the current word.'
	);

	await page.keyboard.press('Space');
	await expect(practiceInput).toHaveValue(`${incorrectInput} `);
	await expect(practicePanel.getByLabel('0 of 10 words complete')).toHaveText('0/10');
	await expect(currentWord).toHaveText(targetWord);

	await practiceInput.selectText();
	await page.keyboard.type(targetWord);
	await expect(currentWord.locator('[data-character-status="correct"]')).toHaveCount(
		targetCharacters.length
	);
	await expect(currentWord.locator('[data-character-status="incorrect"]')).toHaveCount(0);
	await expect(practiceInput).not.toHaveCSS('color', 'rgb(196, 75, 58)');
	await expect(practiceInput).not.toHaveAttribute('aria-invalid', 'true');
	await expect(practicePanel.getByRole('status')).toHaveText('');

	await page.keyboard.press('Space');
	await expect(practiceInput).toHaveValue('');
	await expect(practicePanel.getByLabel('1 of 10 words complete')).toHaveText('1/10');
	currentWord = practiceWords.locator('[data-current-word="true"]');
	await expect(currentWord).not.toHaveText(targetWord);
	expect(await practicePanel.locator('[data-practice-word]').allTextContents()).not.toContain(
		targetWord
	);

	for (let completedWordCount = 1; completedWordCount < 9; completedWordCount += 1) {
		const nextWord = (await practiceWords.locator('[data-current-word="true"]').textContent())!;
		await practiceInput.fill(nextWord);
		await page.keyboard.press('Space');
		await expect(
			practicePanel.getByLabel(`${completedWordCount + 1} of 10 words complete`)
		).toHaveText(`${completedWordCount + 1}/10`);
	}

	const finalWord = (await practiceWords.locator('[data-current-word="true"]').textContent())!;
	await practiceInput.fill(finalWord);
	await expect(practiceInput).toHaveValue('');
	await expect(practicePanel.getByLabel('10 of 10 words complete')).toHaveText('10/10');
	await expect(practicePanel.getByLabel('Practice words')).toHaveCount(0);
	await expect(practicePanel.locator('[data-current-word="true"]')).toHaveCount(0);
	const correctAttemptCount = testCharacterCount + (secondTargetCharacter === undefined ? 0 : 1);
	const expectedAccuracy = ((correctAttemptCount / (correctAttemptCount + 2)) * 100).toFixed(2);
	const results = practicePanel.getByLabel('Typing practice results');
	await expect(results).toBeVisible();
	await expect(results.getByText(`Accuracy: ${expectedAccuracy}%`)).toBeVisible();
	await expect(results.getByText(/^WPM: [1-9]\d*\.\d{2}$/)).toBeVisible();
	await expect(practiceInput).toHaveAttribute('placeholder', 'Press ESC for more practice');
	const completedResults = await results.textContent();
	await practiceInput.fill('x');
	await expect(practiceInput).toHaveValue('');
	await expect(results).toHaveText(completedResults!);
});

test('keeps Repeat enabled without a detail-page toggle', async ({ page }) => {
	await page.route('**/layout-details/*.json', async (route) => {
		await route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: repeatKey,
				authorName: 'ikcelaks',
				likeCount: 0,
				stats: {}
			}
		});
	});
	await page.goto('/layouts/repeat-key?tab=test');

	const repeatTestArea = page.getByPlaceholder('Layout test area');
	await expect(page.getByRole('button', { name: 'Disable repeat key' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Enable repeat key' })).toHaveCount(0);
	await repeatTestArea.focus();
	await page.keyboard.press('a');
	await page.keyboard.press('/');
	await expect(repeatTestArea).toHaveValue('aa');
});

test('generates doubled-letter lessons on a layout with only a Repeat key', async ({ page }) => {
	await page.route('**/layout-details/*.json', (route) =>
		route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: repeatKey,
				authorName: 'ikcelaks',
				likeCount: 0,
				stats: {}
			}
		})
	);
	await page.route('**/languages/english1k.json', (route) =>
		route.fulfill({ json: { name: 'test', words: ['tell', 'bell', 'arrest', 'cost', 'rest'] } })
	);
	await page.goto('/layouts/repeat-key');

	const practice = page.getByRole('tabpanel', { name: 'Typing practice' });
	await practice.getByRole('button', { name: 'Practice lesson settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await dialog.getByRole('tab', { name: 'Special mappings' }).click();
	await expect(dialog.getByText('3 of 5 words match the active remappings.')).toBeVisible();
	await dialog.getByRole('slider', { name: 'Words with remappings' }).fill('100');
	await dialog.getByRole('button', { name: 'Save' }).click();

	const words = practice.locator('[data-practice-word]');
	await expect(words).toHaveCount(10);
	const lesson = await words.allTextContents();
	expect(new Set(lesson)).toEqual(new Set(['tell', 'bell', 'arrest']));

	await page.getByRole('tab', { name: 'Layout feel', exact: true }).click();
	const feel = page.getByRole('tabpanel', { name: 'Layout feel' });
	await expect(feel.getByLabel('Original words').locator('[data-source-word]')).toHaveText(
		lesson.slice(0, 2)
	);
	await feel.getByRole('button', { name: 'Layout feel lesson settings' }).click();
	await dialog.getByRole('tab', { name: 'Special mappings' }).click();
	await dialog.getByRole('button', { name: 'Adjust by type' }).click();
	await expect(dialog.getByRole('slider', { name: 'Repeat preference' })).toHaveValue('100');
});

test('underlines Repeat pairs and persists the shared practice and feel switch', async ({
	page
}) => {
	await page.route('**/layout-details/*.json', (route) =>
		route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: repeatKey,
				authorName: 'ikcelaks',
				likeCount: 0,
				stats: {}
			}
		})
	);
	await page.goto('/layouts/repeat-key?text=tell+bell+arrest+rest');
	const practice = page.getByRole('tabpanel', { name: 'Typing practice' });
	const toggle = practice.getByRole('switch', { name: 'Underline repeat group', exact: true });
	const marked = practice.locator('[data-repeat-group="true"]');
	await expect(toggle).toBeChecked();
	await expect(marked).toHaveText(['l', 'l', 'l', 'l', 'r', 'r']);
	await expect(marked.first()).toHaveCSS('text-decoration-line', 'underline');
	await expect(practice.locator('[data-magic-group="true"]')).toHaveCount(0);
	await toggle.uncheck();
	await expect(marked).toHaveCount(0);
	await page.reload();
	await expect(toggle).not.toBeChecked();
	await expect(marked).toHaveCount(0);
	await page.getByRole('tab', { name: 'Layout feel', exact: true }).click();
	const feel = page.getByRole('tabpanel', { name: 'Layout feel' });
	const feelToggle = feel.getByRole('switch', { name: 'Underline repeat group', exact: true });
	await expect(feelToggle).not.toBeChecked();
	await feelToggle.check();
	await expect(feel.locator('[data-repeat-group="true"]')).toHaveText([
		'l',
		'/',
		'l',
		'/',
		'r',
		'/'
	]);
	await expect(feel.locator('[data-repeat-group="true"]').first()).toHaveCSS(
		'text-decoration-line',
		'underline'
	);
	await page.getByRole('tab', { name: 'Typing practice', exact: true }).click();
	await expect(toggle).toBeChecked();
	await practice.getByRole('textbox', { name: 'Typing practice input' }).pressSequentially('tel/ ');
	await expect(
		practice.locator('[data-completed-word="true"] [data-repeat-group="true"]')
	).toHaveCount(0);
	await expect(marked).toHaveText(['l', 'l', 'r', 'r']);
});

test('highlights both a direct key and Repeat when either can type the next letter', async ({
	page
}) => {
	await page.route('**/layout-details/*.json', async (route) => {
		await route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: repeatKey,
				authorName: 'ikcelaks',
				likeCount: 0,
				stats: {}
			}
		});
	});
	await page.route('**/languages/english1k.json', async (route) => {
		await route.fulfill({
			json: {
				name: 'repeat-key-test',
				words: [
					'hello',
					'letter',
					'coffee',
					'apple',
					'green',
					'tree',
					'book',
					'summer',
					'happy',
					'class'
				]
			}
		});
	});
	await page.goto('/layouts/repeat-key');

	const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceWords = practicePanel.locator('[data-practice-word]');
	await expect(practiceWords).toHaveCount(10);
	const targetWord = (await practiceWords.first().textContent())!;
	const targetCharacters = Array.from(targetWord);
	const repeatedIndex = targetCharacters.findIndex(
		(character, index) => index > 0 && character === targetCharacters[index - 1]
	);
	expect(repeatedIndex).toBeGreaterThan(0);

	await practicePanel.getByRole('switch', { name: 'Highlight next key' }).check();
	const practiceInput = practicePanel.getByRole('textbox', { name: 'Typing practice input' });
	for (const character of targetCharacters.slice(0, repeatedIndex)) {
		await practiceInput.press(character);
	}

	const keyboardPreview = practicePanel.getByRole('img', {
		name: 'repeat-key keyboard preview'
	});
	const directKey = keyboardPreview.locator(`[data-key-char="${targetCharacters[repeatedIndex]}"]`);
	const repeatKeyPreview = keyboardPreview.locator('[data-key-char="@"]');
	await expect(directKey).toHaveAttribute('data-key-next', 'true');
	await expect(repeatKeyPreview).toHaveAttribute('data-key-next', 'true');
	await expect(keyboardPreview.locator('[data-key-next="true"]')).toHaveCount(2);
});

test.describe('unreachable input-layout keys', () => {
	test.use({ catalogVariant: 'full' });

	test('marks night’s unassigned thumb and keeps it out of random lessons', async ({ page }) => {
		await page.goto('/layouts/night');

		const practicePanel = page.getByRole('tabpanel', { name: 'Typing practice' });
		const practiceWords = practicePanel.locator('[data-practice-word]');
		await expect(practiceWords).toHaveCount(10);

		const thumbKey = practicePanel
			.getByRole('img', { name: 'night keyboard preview' })
			.locator('[data-key-char="r"]');
		await expect(thumbKey).toHaveAttribute('data-key-unreachable', 'true');
		await expect(thumbKey).toHaveAttribute(
			'title',
			/No physical mapping from your input layout\. Words with this key are excluded from random lessons\./
		);
		await expect(thumbKey).toHaveAttribute('title', /Simulate thumb keys/);

		const lessonText = (await practiceWords.allTextContents()).join(' ');
		expect(lessonText).not.toMatch(/r/i);

		await practicePanel.getByRole('switch', { name: 'Simulate thumb keys' }).check();
		await expect(thumbKey).not.toHaveAttribute('data-key-unreachable', 'true');
	});
});

test('stages and persists the optional English 10k word bank', async ({ page }) => {
	await page.goto('/layouts/QWERTY');
	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const settings = panel.getByRole('button', { name: 'Practice lesson settings' });
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await expect(panel.locator('[data-practice-word]')).toHaveCount(10);
	await settings.click();
	await expect(dialog.getByLabel('Word bank')).toHaveValue('english1k');
	await dialog.getByLabel('Word bank').selectOption('english10k');
	await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
	await settings.click();
	await expect(dialog.getByLabel('Word bank')).toHaveValue('english1k');
	await dialog.getByLabel('Word bank').selectOption('english10k');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page).toHaveURL(/bank=english10k/);
	await expect(panel.locator('[data-practice-word]')).toHaveCount(10);
	await page.reload();
	await settings.click();
	await expect(dialog.getByLabel('Word bank')).toHaveValue('english10k');
	await dialog.getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(page).toHaveURL(/bank=english1k/);
	await settings.click();
	await expect(dialog.getByLabel('Word bank')).toHaveValue('english1k');
});

for (const tab of ['Typing practice', 'Layout feel']) {
	test(`word-bank credit focuses its selector in ${tab}`, async ({ page }) => {
		await page.goto('/layouts/QWERTY');
		await page.getByRole('tab', { name: tab, exact: true }).click();
		const panel = page.getByRole('tabpanel', { name: tab, exact: true });
		const credit = panel.getByRole('button', { name: 'english_1k', exact: true });
		await credit.focus();
		await credit.press('Enter');
		const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
		await expect(dialog.getByLabel('Word bank')).toBeFocused();
		await expect(dialog.getByRole('tab', { name: 'Special mappings', exact: true })).toBeVisible();
		await expect(dialog.locator('.word-bank-chevron')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(credit).toBeFocused();
	});
}

test('levels cumulatively enable key labels and matching practice words', async ({ page }) => {
	await page.route('**/languages/english1k.json', (route) =>
		route.fulfill({
			json: { name: 'levels', words: ['ask', 'calm', 'wide', 'rough', 'quick'] }
		})
	);
	await page.goto('/layouts/QWERTY');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const levels = panel.getByRole('radiogroup', { name: 'Typing level' });
	const configureButton = panel.getByRole('button', { name: 'Configure typing levels' });
	const inputLayout = panel.getByRole('button', { name: 'Input layout: QWERTY (ANSI)' });
	const words = panel.locator('[data-practice-word]');
	const keyboard = panel.getByLabel('QWERTY keyboard preview');
	await expect(page.getByRole('radiogroup', { name: 'Typing level' })).toHaveCount(1);
	await expect(levels.getByRole('radio', { name: '5' })).toBeChecked();
	await expect(words).toHaveCount(5);

	const [inputLayoutBox, levelsBox, configureBox, keyboardBox] = await Promise.all([
		inputLayout.boundingBox(),
		levels.boundingBox(),
		configureButton.boundingBox(),
		keyboard.boundingBox()
	]);
	expect(inputLayoutBox).not.toBeNull();
	expect(levelsBox).not.toBeNull();
	expect(configureBox).not.toBeNull();
	expect(keyboardBox).not.toBeNull();
	expect(levelsBox!.x).toBeGreaterThan(inputLayoutBox!.x + inputLayoutBox!.width);
	expect(configureBox!.x).toBeGreaterThanOrEqual(levelsBox!.x + levelsBox!.width);
	expect(levelsBox!.y + levelsBox!.height).toBeLessThanOrEqual(keyboardBox!.y);
	expect(configureBox!.x + configureBox!.width).toBeCloseTo(keyboardBox!.x + keyboardBox!.width, 0);

	const enabledKeys = [
		'asdfjkl;',
		'asdfjkl;xcm,',
		'asdfjkl;xcm,weio',
		'asdfjkl;xcm,weiozrghuvn/',
		"qwertyuiop[]\\asdfghjkl;'zxcvbnm,./"
	];
	const expectedWords = ['ask', 'calm', 'wide', 'rough', 'quick'];
	const first = levels.getByRole('radio', { name: '1' });
	await first.click();

	for (let index = 0; index < 5; index++) {
		const radio = levels.getByRole('radio', { name: String(index + 1) });
		await expect(radio).toBeChecked();
		await expect(words).toHaveCount(index + 1);
		expect((await words.allTextContents()).sort()).toEqual(
			expectedWords.slice(0, index + 1).sort()
		);
		const labels = await keyboard
			.locator('[data-key-char]')
			.evaluateAll((keys) => keys.map((key) => key.getAttribute('data-key-char')!));
		expect(labels.sort()).toEqual(Array.from(enabledKeys[index]).sort());
		if (index < 4) await radio.press('ArrowRight');
	}
});

test('custom typing levels can be configured via modal, persisted, and reset', async ({ page }) => {
	await page.route('**/languages/english1k.json', (route) =>
		route.fulfill({
			json: { name: 'custom-levels', words: ['ask', 'qad', 'were'] }
		})
	);
	await page.goto('/layouts/QWERTY');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const levelLabel = panel.getByText('Typing level', { exact: true });
	const configureButton = panel.getByRole('button', { name: 'Configure typing levels' });
	const levels = panel.getByRole('radiogroup', { name: 'Typing level' });
	const words = panel.locator('[data-practice-word]');
	const keyboard = panel.getByLabel('QWERTY keyboard preview');

	const [labelBox, buttonBox, levelsBox] = await Promise.all([
		levelLabel.boundingBox(),
		configureButton.boundingBox(),
		levels.boundingBox()
	]);
	expect(labelBox).not.toBeNull();
	expect(buttonBox).not.toBeNull();
	expect(levelsBox).not.toBeNull();
	expect(levelsBox!.x).toBeGreaterThanOrEqual(labelBox!.x + labelBox!.width);
	expect(buttonBox!.x).toBeGreaterThanOrEqual(levelsBox!.x + levelsBox!.width);

	await levels.getByRole('radio', { name: '1' }).click();
	await expect(words).toHaveText(['ask']);

	await configureButton.click();
	const dialog = page.getByRole('dialog', { name: 'Configure typing levels' });
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByRole('radiogroup', { name: 'Editing level' }).getByRole('radio', {
			name: 'Level 1'
		})
	).toBeChecked();

	const qKey = dialog.locator('[data-level-slot="0,0"]');
	await expect(qKey).toHaveAttribute('data-assigned-level', '5');
	await qKey.click();
	await expect(qKey).toHaveAttribute('data-assigned-level', '1');
	await expect(qKey).toHaveAttribute('aria-pressed', 'true');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();

	await expect(keyboard.locator('[data-key-char="q"]')).toBeVisible();
	expect((await words.allTextContents()).sort()).toEqual(['ask', 'qad']);

	await page.reload();
	await panel
		.getByRole('radiogroup', { name: 'Typing level' })
		.getByRole('radio', { name: '1' })
		.click();
	await expect(
		panel.getByLabel('QWERTY keyboard preview').locator('[data-key-char="q"]')
	).toBeVisible();
	expect((await panel.locator('[data-practice-word]').allTextContents()).sort()).toEqual([
		'ask',
		'qad'
	]);

	await panel.getByRole('button', { name: 'Configure typing levels' }).click();
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Reset' }).click();
	await expect(dialog.locator('[data-level-slot="0,0"]')).toHaveAttribute(
		'data-assigned-level',
		'5'
	);
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();

	await expect(
		panel.getByLabel('QWERTY keyboard preview').locator('[data-key-char="q"]')
	).toHaveCount(0);
	await expect(panel.locator('[data-practice-word]')).toHaveText(['ask']);
});

test('practice lesson settings remain available on levels 1–4 with custom text and remapping balance paused', async ({
	page
}) => {
	await page.route('**/languages/english1k.json', (route) =>
		route.fulfill({
			json: { name: 'english1k', words: ['ask', 'sad', 'lad'] }
		})
	);
	await page.route('**/languages/english10k.json', (route) =>
		route.fulfill({
			json: { name: 'english10k', words: ['ask', 'sad', 'lad', 'flask'] }
		})
	);
	await page.goto('/layouts/QWERTY');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	await panel
		.getByRole('radiogroup', { name: 'Typing level' })
		.getByRole('radio', { name: '1' })
		.click();

	const settingsButton = panel.getByRole('button', { name: 'Practice lesson settings' });
	const wordBankLink = panel.getByRole('button', { name: 'english_1k', exact: true });
	await expect(settingsButton).toBeVisible();
	await expect(wordBankLink).toBeVisible();

	await settingsButton.click();
	const dialog = page.getByRole('dialog', { name: 'Practice lesson' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('radio', { name: 'Custom text' })).toBeDisabled();
	await expect(dialog.getByText(/Custom text is paused on typing levels 1–4/)).toBeVisible();

	await dialog.getByRole('tab', { name: 'Special mappings' }).click();
	await expect(
		dialog.getByText(/Special-mapping word balancing is paused on typing levels 1–4/)
	).toBeVisible();

	await dialog.getByRole('tab', { name: 'Test source' }).click();
	await dialog.getByLabel('Word bank').selectOption('english10k');
	await dialog.getByRole('radio', { name: '25' }).click();
	await dialog.getByRole('tab', { name: 'Test style' }).click();
	await dialog.getByRole('radio', { name: 'Colemak Club' }).click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();

	await expect(panel.getByRole('button', { name: 'english_10k', exact: true })).toBeVisible();
	await expect(panel.locator('.typing-practice-copy--monkeytype')).toHaveCount(0);
	await expect(panel.locator('[data-practice-word]')).toHaveCount(4);
});

test('drags keys to swap them in practice mode, shows Modifications with Reset, and leaves side card unchanged', async ({
	page
}) => {
	await page.goto('/layouts/QWERTY?text=ab');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceInput = panel.getByRole('textbox', { name: 'Typing practice input' });
	const previewKeyboard = panel.getByLabel('QWERTY keyboard preview');
	const sideCardRows = page.locator('.detail-side .layout-display');
	const initialSideCardText = await sideCardRows.innerText();

	const modifications = panel.getByRole('region', { name: 'Modifications' });
	await expect(modifications).toHaveCount(0);

	const aKey = previewKeyboard.locator('[data-key-char="a"]');
	const bKey = previewKeyboard.locator('[data-key-char="b"]');
	await panel.getByRole('switch', { name: 'Highlight next key' }).click();
	await expect(aKey).toHaveAttribute('data-key-next', 'true');

	await aKey.dragTo(bKey);

	// Side panel card remains unchanged.
	await expect(sideCardRows).toHaveText(initialSideCardText);

	// Slots now hold swapped letters and mark both slots modified.
	const swappedSlotA = previewKeyboard.locator('[data-key-slot="1,0"]');
	const swappedSlotB = previewKeyboard.locator('[data-key-slot="2,4"]');
	await expect(swappedSlotA).toHaveAttribute('data-key-char', 'b');
	await expect(swappedSlotB).toHaveAttribute('data-key-char', 'a');
	await expect(swappedSlotB).toHaveAttribute('data-key-next', 'true');
	await expect(swappedSlotA).toHaveAttribute('data-key-modified', 'true');
	await expect(swappedSlotB).toHaveAttribute('data-key-modified', 'true');

	// Modifications section sits under the keyboard and above the options.
	await expect(modifications).toBeVisible();
	const swapItem = modifications.getByRole('listitem', { name: 'a swapped with b' });
	await expect(swapItem).toBeVisible();

	// Hovering a modification highlights its corresponding keys on the keyboard.
	await swapItem.hover();
	await expect(swappedSlotA).toHaveAttribute('data-key-mod-highlighted', 'true');
	await expect(swappedSlotB).toHaveAttribute('data-key-mod-highlighted', 'true');
	await page.mouse.move(0, 0);
	await expect(previewKeyboard.locator('[data-key-mod-highlighted="true"]')).toHaveCount(0);

	const [keysBox, modBox, optionsBox] = await Promise.all([
		panel.locator('.layout-keyboard-workspace-keys').boundingBox(),
		modifications.boundingBox(),
		panel.getByRole('group', { name: 'Keyboard options' }).boundingBox()
	]);
	expect(modBox!.y).toBeGreaterThanOrEqual(keysBox!.y + keysBox!.height - 1);
	expect(optionsBox!.y).toBeGreaterThanOrEqual(modBox!.y + modBox!.height - 1);

	// Practice input uses the swapped positions: pressing 'b' types 'a', pressing 'a' types 'b'.
	await expect(practiceInput).toBeFocused();
	await practiceInput.press('b');
	await practiceInput.press('a');
	await expect(panel.getByLabel('Typing practice results')).toContainText('Accuracy: 100.00%');

	// Reset clears modifications, restores original slots, and returns focus to input.
	await modifications.getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(modifications).toHaveCount(0);
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-char',
		'b'
	);
	await expect(practiceInput).toBeFocused();
});

test('practice drag-and-drop and Modifications are disabled in Creator Edit mode', async ({
	page
}) => {
	await page.goto('/create?edit=1&text=ab');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	await expect(panel.getByRole('region', { name: 'Modifications' })).toHaveCount(0);
	await expect(panel.locator('[data-drop-slot]')).toHaveCount(0);
});

test('toggles Disable/Enable next to Reset and persists modifications in the URL across reload and tabs', async ({
	page
}) => {
	await page.goto('/layouts/QWERTY?text=ab');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceInput = panel.getByRole('textbox', { name: 'Typing practice input' });
	const previewKeyboard = panel.getByLabel('QWERTY keyboard preview');
	const aKey = previewKeyboard.locator('[data-key-char="a"]');
	const bKey = previewKeyboard.locator('[data-key-char="b"]');

	await aKey.dragTo(bKey);
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=ab&mods=1.0-2.4');

	// Reloading preserves active modifications from the URL.
	await page.reload();
	const modifications = panel.getByRole('region', { name: 'Modifications' });
	await expect(modifications).toBeVisible();
	await expect(modifications.getByRole('listitem', { name: 'a swapped with b' })).toBeVisible();
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'b'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);

	// Disable pauses the modifications while keeping them listed, updates the URL, and restores base typing.
	const disableButton = modifications.getByRole('button', { name: 'Disable', exact: true });
	await expect(disableButton).toBeVisible();
	await disableButton.click();

	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=ab&mods=1.0-2.4&modsOff=1');
	await expect(modifications).toHaveAttribute('data-practice-modifications-disabled', 'true');
	const enableButton = modifications.getByRole('button', { name: 'Enable', exact: true });
	await expect(enableButton).toBeVisible();
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-char',
		'b'
	);
	await expect(panel.locator('[data-drop-slot]')).toHaveCount(0);

	// Reloading preserves the disabled state.
	await page.reload();
	await expect(modifications).toHaveAttribute('data-practice-modifications-disabled', 'true');
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);
	await practiceInput.press('a');
	await expect(practiceInput).toHaveValue('a');
	await page.keyboard.press('Escape');

	// Enabling restores the swap and clears modsOff from the URL.
	await modifications.getByRole('button', { name: 'Enable', exact: true }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=ab&mods=1.0-2.4');
	await expect(modifications).not.toHaveAttribute('data-practice-modifications-disabled');
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'b'
	);

	// Switching tabs retains mods in the URL and restores them on return.
	await page.getByRole('tab', { name: 'Stats' }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=stats&text=ab&mods=1.0-2.4');
	await page.getByRole('tab', { name: 'Typing practice' }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=ab&mods=1.0-2.4');
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'b'
	);

	// Typing now uses the re-enabled swap, and Reset removes mods from the URL.
	await modifications.getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=ab');
	await expect(modifications).toHaveCount(0);
	await expect(practiceInput).toBeFocused();
});

test('composes Anglemod on top of practice swaps, persists anglemod=1 in URL, and animates on toggle', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.goto('/layouts/QWERTY?text=zx');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const previewKeyboard = panel.getByLabel('QWERTY keyboard preview');
	const anglemodButton = page
		.locator('.detail-side')
		.getByRole('button', { name: 'Anglemod', exact: true });

	// Swap z (2,0) and x (2,1) first.
	await previewKeyboard
		.locator('[data-key-slot="2,0"]')
		.dragTo(previewKeyboard.locator('[data-key-slot="2,1"]'));
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=zx&mods=2.0-2.1');

	const modifications = panel.getByRole('region', { name: 'Modifications' });
	await expect(modifications.getByRole('listitem', { name: 'z swapped with x' })).toBeVisible();

	// Toggle Anglemod ON: bottom-left rotates x z c v b -> z c v b x while keeping Modifications invariant.
	await anglemodButton.click();
	await expect(page).toHaveURL('/layouts/QWERTY?tab=practice&text=zx&mods=2.0-2.1&anglemod=1');
	await expect(anglemodButton).toHaveAttribute('aria-pressed', 'true');

	// Verify WAAPI animations start on the 5 bottom-left keys and 2,4 arcs upward (over).
	const enableAnimations = await previewKeyboard.evaluate((el) => {
		const count = ['2,0', '2,1', '2,2', '2,3', '2,4'].reduce((acc, slot) => {
			const key = el.querySelector(`[data-key-slot="${slot}"]`);
			return acc + (key ? key.getAnimations().length : 0);
		}, 0);
		const arcKey = el.querySelector('[data-key-slot="2,4"]');
		const arcAnim = arcKey?.getAnimations()[0];
		const effect = arcAnim?.effect as KeyframeEffect | null | undefined;
		const midFrame = effect?.getKeyframes?.().find((frame) => frame.offset === 0.55);
		const transform = typeof midFrame?.transform === 'string' ? midFrame.transform : '';
		const match = /translate\([^,]+,\s*([-\d.]+)px\)/.exec(transform);
		return {
			count,
			midY: match ? Number(match[1]) : null
		};
	});
	expect(enableAnimations.count).toBeGreaterThanOrEqual(5);
	expect(enableAnimations.midY).not.toBeNull();
	expect(enableAnimations.midY!).toBeLessThan(0);

	await expect(previewKeyboard.locator('[data-key-slot="2,0"]')).toHaveAttribute(
		'data-key-char',
		'z'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,1"]')).toHaveAttribute(
		'data-key-char',
		'c'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-char',
		'x'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,0"]')).toHaveAttribute(
		'data-key-modified',
		'true'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-modified',
		'true'
	);
	await expect(modifications.getByRole('listitem', { name: 'z swapped with x' })).toBeVisible();

	// Reload preserves both mods and anglemod=1.
	await page.reload();
	await expect(anglemodButton).toHaveAttribute('aria-pressed', 'true');
	await expect(previewKeyboard.locator('[data-key-slot="2,0"]')).toHaveAttribute(
		'data-key-char',
		'z'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-char',
		'x'
	);
	await expect(modifications.getByRole('listitem', { name: 'z swapped with x' })).toBeVisible();

	// Swap displayed z (at 2,0, logical 2,1) onto a (at 1,0) while Anglemod is active, then turn Anglemod OFF.
	await previewKeyboard
		.locator('[data-key-slot="2,0"]')
		.dragTo(previewKeyboard.locator('[data-key-slot="1,0"]'));
	await expect(modifications.getByRole('listitem', { name: "a moved to x's spot" })).toBeVisible();
	await expect(modifications.getByRole('listitem', { name: "x moved to z's spot" })).toBeVisible();
	const zToAItem = modifications.getByRole('listitem', { name: "z moved to a's spot" });
	await expect(zToAItem).toBeVisible();

	// Hovering a modification while Anglemod is active highlights the rotated display slots.
	await zToAItem.hover();
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-mod-highlighted',
		'true'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,4"]')).toHaveAttribute(
		'data-key-mod-highlighted',
		'true'
	);
	await page.mouse.move(0, 0);

	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'z'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,0"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);

	await anglemodButton.click();
	await expect(anglemodButton).toHaveAttribute('aria-pressed', 'false');
	await expect(page).not.toHaveURL(/anglemod=1/);

	// Verify WAAPI animations start on all 5 keys and 2,0 arcs downward underneath 2,1.
	const disableAnimations = await previewKeyboard.evaluate((el) => {
		const count = ['2,0', '2,1', '2,2', '2,3', '2,4'].reduce((acc, slot) => {
			const key = el.querySelector(`[data-key-slot="${slot}"]`);
			return acc + (key ? key.getAnimations().length : 0);
		}, 0);
		const returnKey = el.querySelector<HTMLElement>('[data-key-slot="2,0"]');
		const slideKey = el.querySelector<HTMLElement>('[data-key-slot="2,1"]');
		const arcAnim = returnKey?.getAnimations()[0];
		const effect = arcAnim?.effect as KeyframeEffect | null | undefined;
		const midFrame = effect?.getKeyframes?.().find((frame) => frame.offset === 0.55);
		const transform = typeof midFrame?.transform === 'string' ? midFrame.transform : '';
		const match = /translate\([^,]+,\s*([-\d.]+)px\)/.exec(transform);
		return {
			count,
			midY: match ? Number(match[1]) : null,
			returnZ: returnKey
				? Number(getComputedStyle(returnKey).zIndex || returnKey.style.zIndex || 0)
				: null,
			slideZ: slideKey
				? Number(getComputedStyle(slideKey).zIndex || slideKey.style.zIndex || 0)
				: null
		};
	});
	expect(disableAnimations.count).toBeGreaterThanOrEqual(5);
	expect(disableAnimations.midY).not.toBeNull();
	expect(disableAnimations.midY!).toBeGreaterThan(0);
	expect(disableAnimations.returnZ).not.toBeNull();
	expect(disableAnimations.slideZ).not.toBeNull();
	expect(disableAnimations.returnZ!).toBeLessThan(disableAnimations.slideZ!);
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'z'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,0"]')).toHaveAttribute(
		'data-key-char',
		'x'
	);
	await expect(previewKeyboard.locator('[data-key-slot="2,1"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);
	await expect(modifications.getByRole('listitem', { name: "a moved to x's spot" })).toBeVisible();
	await expect(modifications.getByRole('listitem', { name: "x moved to z's spot" })).toBeVisible();
	await expect(modifications.getByRole('listitem', { name: "z moved to a's spot" })).toBeVisible();

	// Reverting one step of the 3-key cycle leaves the remaining 2-key swap, and reverting that clears Modifications.
	await modifications.getByRole('button', { name: "Revert a moved to x's spot" }).click();
	await expect(modifications.getByRole('listitem', { name: 'z swapped with x' })).toBeVisible();
	await expect(previewKeyboard.locator('[data-key-slot="1,0"]')).toHaveAttribute(
		'data-key-char',
		'a'
	);
	await modifications.getByRole('button', { name: 'Revert z swapped with x' }).click();
	await expect(modifications).toHaveCount(0);
});
