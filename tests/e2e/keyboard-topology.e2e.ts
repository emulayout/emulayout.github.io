import { expect, test } from './fixtures/test';
import { easyHarlot } from '../fixtures/topologyLayouts';
import { LAYOUT_DETAIL_VERSION } from '../../src/lib/layoutDetails';

test.beforeEach(async ({ page }) => {
	await page.route('**/layout-details/*.json', (route) =>
		route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout: easyHarlot('iso'),
				authorName: 'Test author',
				likeCount: 0,
				stats: {}
			}
		})
	);
	await page.route('**/all-layouts.json', (route) =>
		route.fulfill({ json: [easyHarlot('iso'), easyHarlot('ansi')] })
	);
});

test('preserves ISO positions or shifts to ANSI with consistent typing, preview, Feel and persistence', async ({
	page
}) => {
	await page.goto('/layouts/easy-harlot-iso?tab=test');
	const field = page.getByPlaceholder('Layout test area');
	const q = page.locator('.keyboard-preview__key[data-key-char="q"]');
	await expect(q).toHaveAttribute('data-key-unreachable', 'true');
	await expect(q).toHaveAttribute('title', /no counterpart on your ANSI keyboard/);
	await field.press('q');
	await field.press('a');
	await field.press('z');
	await expect(field).toHaveValue('bnx');

	await page.getByRole('button', { name: 'Input layout: QWERTY (ANSI)' }).click();
	const dialog = page.getByRole('dialog', { name: 'Configure input layout' });
	await dialog.getByLabel('ISO layouts on ANSI hardware').selectOption('shift');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(q).not.toHaveAttribute('data-key-unreachable');
	await field.press('Escape');
	await field.press('q');
	await field.press('a');
	await field.press('z');
	await expect(field).toHaveValue('bnq');
	await page.reload();
	await expect(q).not.toHaveAttribute('data-key-unreachable');
	await field.press('z');
	await expect(field).toHaveValue('q');

	await page.goto('/layouts/easy-harlot-iso?tab=feel&text=q');
	// The remapped prompt uses Z, which is now the physical input for the ISO extra key.
	await expect(page.getByLabel('Layout feel words', { exact: true })).toHaveText('z');
	await page.getByRole('button', { name: 'Input layout: QWERTY (ANSI)' }).click();
	await dialog
		.getByRole('combobox', { name: 'Keyboard topology', exact: true })
		.selectOption('iso');
	await dialog.getByLabel('Row 3, key 1', { exact: true }).fill('§');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(q).not.toHaveAttribute('data-key-unreachable');
	await page.goto('/layouts/easy-harlot-iso?tab=test');
	await field.press('z');
	await field.dispatchEvent('keydown', { key: '§', code: 'IntlBackslash' });
	await expect(field).toHaveValue('xq');
});

test('ortholinear hardware hides ANSI/ISO options and suffixes and preserves hardware when selecting a base', async ({
	page
}) => {
	await page.goto('/layouts/easy-harlot-iso?tab=test');
	await page.getByRole('button', { name: 'Input layout: QWERTY (ANSI)', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Configure input layout' });
	const geometry = dialog.getByRole('combobox', { name: 'Keyboard geometry' });
	await dialog
		.getByRole('combobox', { name: 'Keyboard topology', exact: true })
		.selectOption('iso');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await page.getByRole('button', { name: 'Input layout: QWERTY UK (ISO)', exact: true }).click();
	await geometry.selectOption({ label: 'Ortholinear' });
	await expect(dialog.getByRole('combobox', { name: 'Keyboard topology' })).toHaveCount(0);
	await expect(dialog.getByRole('combobox', { name: 'ISO layouts on ANSI hardware' })).toHaveCount(
		0
	);
	await expect(dialog.getByText('Potentially missing ANSI keys:')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await page.reload();
	await page.getByRole('button', { name: 'Input layout: QWERTY', exact: true }).click();
	await expect(geometry).toHaveValue('ortho');
	await dialog.getByRole('combobox', { name: 'Base layout' }).fill('easy-harlot-iso');
	await dialog.getByRole('option', { name: 'easy-harlot-iso', exact: true }).click();
	await expect(geometry).toHaveValue('ortho');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Input layout: easy-harlot-iso', exact: true })
	).toBeVisible();
	const field = page.getByPlaceholder('Layout test area');
	await field.press('b');
	await expect(field).toHaveValue('b');
});

test('QWERTY ISO defaults populate UK keys and persist without becoming Custom', async ({
	page
}) => {
	await page.goto('/layouts/easy-harlot-iso?tab=test');
	await page.getByRole('button', { name: 'Input layout: QWERTY (ANSI)', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Configure input layout' });
	await dialog
		.getByRole('combobox', { name: 'Keyboard topology', exact: true })
		.selectOption('iso');
	await expect(dialog.getByRole('textbox', { name: 'Row 3, key 1', exact: true })).toHaveValue(
		'\\'
	);
	await expect(dialog.locator('[data-keyboard-input-slot="0,12"]')).toHaveValue('#');
	await expect(dialog.getByText(/QWERTY uses UK defaults/)).toHaveCount(0);
	await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Input layout: QWERTY UK (ISO)', exact: true })
	).toBeVisible();
	await page.reload();
	const field = page.getByPlaceholder('Layout test area');
	await field.press('Backslash');
	await expect(field).toHaveValue('q');
	await page.getByRole('button', { name: 'Input layout: QWERTY UK (ISO)', exact: true }).click();
	await expect(dialog.getByRole('textbox', { name: 'Row 3, key 1', exact: true })).toHaveValue(
		'\\'
	);
});

test('pins independent UK and US presets and expands hardware controls above Base layout', async ({
	page
}) => {
	await page.goto('/layouts/easy-harlot-iso?tab=test');
	await page.getByRole('button', { name: 'Input layout: QWERTY (ANSI)', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Configure input layout' });
	const geometry = dialog.getByRole('combobox', { name: 'Keyboard geometry' });
	const topology = dialog.getByRole('combobox', { name: 'Keyboard topology', exact: true });
	const fit = dialog.getByRole('combobox', { name: 'ISO layouts on ANSI hardware' });
	const base = dialog.getByRole('combobox', { name: 'Base layout' });
	const initial = await Promise.all(
		[geometry, topology, fit, base].map((locator) => locator.boundingBox())
	);
	expect(initial.every(Boolean)).toBe(true);
	expect(Math.abs(initial[0]!.y - initial[1]!.y)).toBeLessThan(2);
	expect(Math.abs(initial[0]!.y - initial[2]!.y)).toBeLessThan(2);
	expect(initial[3]!.y).toBeGreaterThan(initial[0]!.y + initial[0]!.height);
	await topology.selectOption('iso');
	await expect(base).toHaveValue('QWERTY UK (ISO)');
	await expect(fit).toHaveCount(0);
	const expanded = await geometry.boundingBox();
	expect(expanded!.width).toBeGreaterThan(initial[0]!.width * 1.3);
	await dialog.getByRole('button', { name: 'Show layout options' }).click();
	await expect(dialog.getByRole('listbox').getByRole('option').nth(0)).toHaveText(
		'QWERTY UK (ISO)'
	);
	await expect(dialog.getByRole('listbox').getByRole('option').nth(1)).toHaveText('QWERTY');
	await dialog.getByRole('option', { name: 'QWERTY', exact: true }).click();
	await expect(base).toHaveValue('QWERTY');
	await expect(dialog.getByRole('textbox', { name: 'Row 3, key 1', exact: true })).toHaveValue('');
	await dialog.getByRole('button', { name: 'Show layout options' }).click();
	await expect(dialog.getByRole('listbox').getByRole('option').nth(0)).toHaveText(
		'QWERTY UK (ISO)'
	);
	await dialog.getByRole('option', { name: 'QWERTY UK (ISO)', exact: true }).click();
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(
		page.getByRole('button', { name: 'Input layout: QWERTY UK (ISO)', exact: true })
	).toBeVisible();
});

test('recognizes a new ISO catalog name and positions its extra key correctly', async ({
	page
}) => {
	const layout = easyHarlot('iso');
	layout[0] = 'newly-added-iso';
	await page.route('**/layout-details/*.json', (route) =>
		route.fulfill({
			json: {
				version: LAYOUT_DETAIL_VERSION,
				layout,
				authorName: 'Test author',
				likeCount: 0,
				stats: {}
			}
		})
	);
	await page.goto('/layouts/newly-added-iso?tab=test');
	const field = page.getByPlaceholder('Layout test area');
	const extra = page.locator('.keyboard-preview__key[data-key-char="q"]');
	await expect(extra).toHaveAttribute('data-key-unreachable', 'true');
	await expect(extra).toHaveAttribute('title', /no counterpart on your ANSI keyboard/);
	await field.press('q');
	await field.press('a');
	await field.press('z');
	await expect(field).toHaveValue('bnx');
	const upper = await page.locator('.keyboard-preview__key[data-key-char="b"]').boundingBox();
	const home = await page.locator('.keyboard-preview__key[data-key-char="n"]').boundingBox();
	expect(upper).not.toBeNull();
	expect(home).not.toBeNull();
	// The normal home-row stagger is less than one key; the bad fallback adds a whole key.
	expect(Math.abs(home!.x - upper!.x)).toBeLessThan(upper!.width);
});

test('clicking a crossed-out ISO/ANSI mismatch key opens Input layout on Keyboard topology', async ({
	page
}) => {
	await page.goto('/layouts/easy-harlot-iso?tab=practice');
	const qButton = page.getByRole('button', {
		name: 'Configure input layout for unavailable key q'
	});
	await expect(qButton).toHaveAttribute('data-key-unreachable', 'true');
	await expect(qButton).toHaveAttribute('title', /Click to configure Input layout/);
	await qButton.click();

	const dialog = page.getByRole('dialog', { name: 'Configure input layout' });
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByRole('combobox', { name: 'Keyboard topology', exact: true })
	).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(qButton).toBeFocused();

	await qButton.click();
	await expect(dialog).toBeVisible();
	await dialog.getByLabel('ISO layouts on ANSI hardware').selectOption('shift');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(dialog).toBeHidden();

	await expect(qButton).toHaveCount(0);
	const qKey = page.locator('.keyboard-preview__key[data-key-char="q"]');
	await expect(qKey).not.toHaveAttribute('data-key-unreachable');
});

test('dragging a crossed-out ISO mismatch key to an empty ANSI slot moves it without opening the modal', async ({
	page
}) => {
	await page.goto('/layouts/easy-harlot-iso?tab=practice&text=q');

	const panel = page.getByRole('tabpanel', { name: 'Typing practice' });
	const practiceInput = panel.getByRole('textbox', { name: 'Typing practice input' });
	const qButton = page.getByRole('button', {
		name: 'Configure input layout for unavailable key q'
	});
	const emptySlot = panel
		.locator('[data-keyboard-row="2"] [data-drop-slot]:not([data-key-char])')
		.first();

	await qButton.dragTo(emptySlot);

	// Dragging must not trigger the Input layout modal.
	await expect(page.getByRole('dialog', { name: 'Configure input layout' })).toHaveCount(0);
	await expect(qButton).toHaveCount(0);

	const movedQ = panel.locator('.keyboard-preview__key[data-key-char="q"]');
	await expect(movedQ).not.toHaveAttribute('data-key-unreachable');
	await expect(movedQ).toHaveAttribute('data-key-modified', 'true');

	const modifications = panel.getByRole('region', { name: 'Modifications' });
	await expect(modifications).toBeVisible();
	await expect(modifications.getByRole('listitem', { name: /q moved to Row 3/ })).toBeVisible();

	await modifications.getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(modifications).toHaveCount(0);
	await expect(qButton).toBeVisible();
	await expect(practiceInput).toBeFocused();
});
