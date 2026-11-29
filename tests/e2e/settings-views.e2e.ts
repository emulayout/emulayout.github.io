import { createDefaultViewSnapshot } from '$lib/filterSnapshot';
import { COMPACT_STAT_FIELD_COUNT } from '$lib/statsDerivation';
import { expect, test } from './fixtures/test';

function backupView(id: string, name: string) {
	return {
		id,
		name,
		snapshot: createDefaultViewSnapshot(),
		createdAt: 100
	};
}

test('defaults to row stagger, persists the toolbar choice, and omits it from Settings', async ({
	page
}) => {
	await page.goto('/?stats=0&testArea=0&likes=0&newIndicator=0');
	const keyboard = page
		.locator('.results-toolbar-keyboard')
		.getByRole('radiogroup', { name: 'Keyboard geometry' });
	await expect(keyboard.getByRole('radio')).toHaveText(['Row-staggered', 'Ortholinear']);
	await expect(keyboard.getByRole('radio', { name: 'Row-staggered' })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	await keyboard.getByRole('radio', { name: 'Ortholinear' }).click();

	await page.getByRole('button', { name: 'Settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog.getByRole('radiogroup', { name: 'Keyboard geometry' })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Close' }).click();

	await page.reload();
	await expect(keyboard.getByRole('radio', { name: 'Ortholinear' })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem('keyboardGeometry')))
		.toBe('column-stagger');
});

test('loads geometry-specific analyzer stats once and restores them from cache', async ({
	page
}) => {
	const ortho = Array<number>(COMPACT_STAT_FIELD_COUNT).fill(0);
	ortho[0] = 3000;
	ortho[9] = 100;
	const rowstag = [...ortho];
	rowstag[9] = 200;
	let orthoRequests = 0;
	let rowstagRequests = 0;

	await page.route('**/layout-stats-cmini-monkeyracer-ortho-none.json', async (route) => {
		orthoRequests += 1;
		await route.fulfill({ json: { QWERTY: ortho } });
	});
	await page.route('**/layout-stats-cmini-monkeyracer-rowstag-none.json', async (route) => {
		rowstagRequests += 1;
		await route.fulfill({ json: { QWERTY: rowstag } });
	});

	await page.goto('/?name=QWERTY&stats=1&testArea=0&likes=0&newIndicator=0');
	const stats = page.locator('[data-layout-name="QWERTY"]').getByLabel('cmini core statistics');
	await expect(stats.getByText('2.00%', { exact: true })).toBeVisible();

	const keyboardControl = page.locator('.results-toolbar-keyboard');
	const keyboard = keyboardControl.getByRole('radiogroup', { name: 'Keyboard geometry' });
	await expect(keyboardControl.getByText('Keyboard', { exact: true })).toBeVisible();
	const rowStagger = keyboard.getByRole('radio', { name: 'Row-staggered' });
	await expect(rowStagger).toHaveAttribute('aria-checked', 'true');
	await rowStagger.focus();
	await rowStagger.press('ArrowRight');
	await expect(keyboard.getByRole('radio', { name: 'Ortholinear' })).toHaveAttribute(
		'aria-checked',
		'true'
	);

	await expect(stats.getByText('1.00%', { exact: true })).toBeVisible();
	await keyboard.getByRole('radio', { name: 'Row-staggered' }).click();
	await expect(stats.getByText('2.00%', { exact: true })).toBeVisible();
	await expect(page.getByText('Loading analyzer stats…')).toHaveCount(0);
	expect(orthoRequests).toBe(1);
	expect(rowstagRequests).toBe(1);
	await expect(page.getByRole('radiogroup', { name: 'Stats display' })).toHaveCount(0);
});

test('selectively exports and replaces custom views from pasted backup text', async ({ page }) => {
	const localBackup = {
		version: 1,
		filters: [backupView('local-one', 'Local one'), backupView('local-two', 'Local two')]
	};
	await page.addInitScript((backup) => {
		localStorage.setItem('emulayout:saved-filters', JSON.stringify(backup));
	}, localBackup);
	await page.goto('/?stats=0&testArea=0&likes=0&newIndicator=0');

	await page.getByRole('button', { name: 'Settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog).toBeVisible();

	await dialog.getByRole('tab', { name: 'Export views' }).click();
	const exportPanel = dialog.getByRole('tabpanel', { name: 'Export views' });
	await expect(exportPanel.getByRole('checkbox', { name: 'Local one' })).toBeChecked();
	await expect(
		exportPanel.getByRole('button', { name: 'Download file' }).locator('svg')
	).toHaveCount(1);
	await exportPanel.getByRole('checkbox', { name: 'Local two' }).uncheck();
	const exported = JSON.parse(await exportPanel.getByLabel('Backup JSON').inputValue()) as {
		filters: { name: string; snapshot: Record<string, unknown> }[];
	};
	expect(exported.filters.map((view) => view.name)).toEqual(['Local one']);
	expect(exported.filters[0].snapshot).toEqual({});
	const downloadStarted = page.waitForEvent('download');
	await exportPanel.getByRole('button', { name: 'Download file' }).click();
	const download = await downloadStarted;
	expect(download.suggestedFilename()).toMatch(/^emulayout-views-\d{4}-\d{2}-\d{2}\.json$/);

	await dialog.getByRole('tab', { name: 'Import views' }).click();
	const importPanel = dialog.getByRole('tabpanel', { name: 'Import views' });
	await expect(importPanel.locator('.backup-file-button svg')).toHaveCount(1);
	const incomingBackup = {
		version: 1,
		filters: [backupView('new-one', 'New one'), backupView('new-two', 'New two')]
	};
	await importPanel.getByLabel('Backup JSON').fill(JSON.stringify(incomingBackup));
	await importPanel.getByRole('button', { name: 'Review pasted views' }).click();
	await importPanel.getByRole('checkbox', { name: 'New two' }).uncheck();
	await importPanel.getByRole('radio', { name: /Replace all views/ }).check();
	await importPanel.getByRole('button', { name: 'Import view' }).click();
	await expect(dialog.getByRole('status')).toContainText(
		'1 view imported, replacing the previous collection.'
	);
	await expect(importPanel.getByLabel('Backup JSON')).toHaveValue('');
	await expect(importPanel.getByLabel('Backup JSON')).toBeFocused();
	await expect(importPanel.getByRole('group', { name: 'Import behavior' })).toHaveCount(0);

	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(page.getByRole('tab', { name: 'New one' })).toBeVisible();
	await expect(page.getByRole('tab', { name: 'Local one' })).toHaveCount(0);
	await expect(page.getByRole('tab', { name: 'Local two' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Settings' }).click();
	await dialog.getByRole('tab', { name: 'Import views' }).click();
	const fileBackup = {
		version: 1,
		filters: [backupView('new-one', 'New one'), backupView('added', 'Added from file')]
	};
	await importPanel.getByLabel('Choose JSON file').setInputFiles({
		name: 'views-backup.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify(fileBackup))
	});
	await importPanel.getByRole('checkbox', { name: 'New one' }).uncheck();
	await importPanel.getByRole('button', { name: 'Import view' }).click();
	await expect(dialog.getByRole('status')).toHaveText('1 view imported.');
	await expect(importPanel.getByLabel('Backup JSON')).toHaveValue('');
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(page.getByRole('tab', { name: 'New one' })).toBeVisible();
	await expect(page.getByRole('tab', { name: 'Added from file' })).toBeVisible();
});

test('keeps dark background before layout.css loads on reload without flashing white', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => {
		localStorage.setItem('theme', 'dark');
	});

	let markCssRequested!: () => void;
	const cssRequested = new Promise<void>((resolve) => {
		markCssRequested = resolve;
	});
	let releaseCss!: () => void;
	const cssBlocked = new Promise<void>((resolve) => {
		releaseCss = resolve;
	});

	await page.route('**/layout.css*', async (route) => {
		markCssRequested();
		await cssBlocked;
		await route.continue();
	});

	try {
		await page.goto('/?stats=0&testArea=0&likes=0&newIndicator=0', {
			waitUntil: 'domcontentloaded'
		});
		await cssRequested;

		await page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
					);
				})
		);

		const preCssState = await page.evaluate(() => ({
			hasDark: document.documentElement.classList.contains('dark'),
			hasThemeLoaded: document.documentElement.classList.contains('theme-loaded'),
			htmlBg: getComputedStyle(document.documentElement).backgroundColor,
			bodyBg: getComputedStyle(document.body).backgroundColor
		}));

		expect(preCssState).toEqual({
			hasDark: true,
			hasThemeLoaded: false,
			htmlBg: 'rgb(16, 15, 13)',
			bodyBg: 'rgb(16, 15, 13)'
		});
	} finally {
		releaseCss();
	}

	const themeButton = page.getByRole('button', { name: 'Theme: dark. Switch to system mode' });
	await expect(themeButton).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => ({
				hasDark: document.documentElement.classList.contains('dark'),
				hasThemeLoaded: document.documentElement.classList.contains('theme-loaded'),
				htmlBg: getComputedStyle(document.documentElement).backgroundColor,
				bodyBg: getComputedStyle(document.body).backgroundColor
			}))
		)
		.toEqual({
			hasDark: true,
			hasThemeLoaded: true,
			htmlBg: 'rgb(16, 15, 13)',
			bodyBg: 'rgb(16, 15, 13)'
		});

	await themeButton.click();
	await expect
		.poll(() =>
			page.evaluate(() => ({
				hasDark: document.documentElement.classList.contains('dark'),
				htmlBg: getComputedStyle(document.documentElement).backgroundColor,
				bodyBg: getComputedStyle(document.body).backgroundColor
			}))
		)
		.toEqual({
			hasDark: false,
			htmlBg: 'rgb(244, 244, 244)',
			bodyBg: 'rgb(244, 244, 244)'
		});
});

test('shows dev AKL sync button left of help, surfaces errors, and reloads on success', async ({
	page
}) => {
	let attempt = 0;
	let markFirstRequestSeen!: () => void;
	const firstRequestSeen = new Promise<void>((resolve) => {
		markFirstRequestSeen = resolve;
	});
	let releaseFirstRequest!: () => void;
	const firstRequestBlocked = new Promise<void>((resolve) => {
		releaseFirstRequest = resolve;
	});

	await page.route('**/__dev/sync-akl', async (route) => {
		expect(route.request().method()).toBe('POST');
		attempt += 1;
		if (attempt === 1) {
			markFirstRequestSeen();
			await firstRequestBlocked;
			await route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({ ok: false, error: 'Network error' })
			});
			return;
		}
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ ok: true })
		});
	});

	await page.goto('/?stats=0&testArea=0&likes=0&newIndicator=0');

	const actions = page.locator('.app-header-actions');
	const syncButton = actions.getByRole('button', { name: 'Sync AKL data (dev)' });
	const helpButton = actions.getByRole('button', { name: /help hints/i });
	await expect(syncButton).toBeVisible();
	await expect(helpButton).toBeVisible();

	const buttonOrder = await actions
		.locator('button, a')
		.evaluateAll((elements) => elements.map((el) => el.getAttribute('aria-label')));
	const syncIndex = buttonOrder.indexOf('Sync AKL data (dev)');
	const helpIndex = buttonOrder.findIndex((label) => label !== null && /help hints/i.test(label));
	expect(syncIndex).toBeGreaterThan(-1);
	expect(helpIndex).toBe(syncIndex + 1);

	try {
		await syncButton.click();
		await firstRequestSeen;

		const syncingButton = actions.getByRole('button', { name: 'Syncing AKL data…' });
		await expect(syncingButton).toBeDisabled();
		await expect(syncingButton).toHaveAttribute('aria-busy', 'true');
	} finally {
		releaseFirstRequest();
	}

	const retryButton = actions.getByRole('button', {
		name: 'AKL sync failed: Network error. Click to retry'
	});
	await expect(retryButton).toBeEnabled();

	await Promise.all([page.waitForEvent('load'), retryButton.click()]);
	await expect(actions.getByRole('button', { name: 'Sync AKL data (dev)' })).toBeVisible();
	expect(attempt).toBe(2);
});
