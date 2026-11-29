import { STATS_CORPUS_STORAGE_KEY } from '$lib/statsAnalyzers';
import { expect, test } from './fixtures/test';

test('persists stats corpus selection from the results toolbar', async ({ page }) => {
	await page.goto('/?stats=0&testArea=0&likes=0&newIndicator=0');

	const corpus = page.getByRole('combobox', { name: 'Corpus' });
	await expect(corpus).toHaveValue('monkeyracer');

	await corpus.selectOption({ label: 'Reddit' });
	await expect(corpus).toHaveValue('reddit');
	expect(await page.evaluate((key) => localStorage.getItem(key), STATS_CORPUS_STORAGE_KEY)).toBe(
		'reddit'
	);

	await page.reload();
	await expect(page.getByRole('combobox', { name: 'Corpus' })).toHaveValue('reddit');
});

test('wraps similar-layouts status cleanly without overlapping toolbar controls', async ({
	page
}) => {
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.goto('/?similar=Colemak-DH&stats=0&testArea=0&likes=0&newIndicator=0');

	const shell = page.locator('#results-status');
	const status = shell.locator('.results-toolbar-status');
	const viewModes = shell.locator('.results-toolbar-view-modes');

	await expect(status).toContainText('similar to Colemak-DH');
	await expect(viewModes).toBeVisible();

	const [shellBox, statusBox, viewModesBox] = await Promise.all([
		shell.boundingBox(),
		status.boundingBox(),
		viewModes.boundingBox()
	]);

	expect(shellBox).not.toBeNull();
	expect(statusBox).not.toBeNull();
	expect(viewModesBox).not.toBeNull();

	expect(statusBox!.width).toBeGreaterThan(180);
	expect(statusBox!.height).toBeLessThan(60);

	const sideBySideWithoutOverlap = statusBox!.x + statusBox!.width <= viewModesBox!.x + 1;
	const stackedWithoutOverlap = statusBox!.y + statusBox!.height <= viewModesBox!.y + 1;
	expect(sideBySideWithoutOverlap || stackedWithoutOverlap).toBe(true);

	expect(viewModesBox!.x + viewModesBox!.width).toBeLessThanOrEqual(
		shellBox!.x + shellBox!.width + 1
	);
});
