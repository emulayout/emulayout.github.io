import { describe, expect, test } from 'bun:test';
import { ENGLISH_1K_WORD_POOL_URL, loadTypingPracticeWords } from '$lib/typingPracticeWords';

describe('typing practice word loading', () => {
	test('loads and validates the vendored English 1k payload', async () => {
		const payload = await Bun.file('static/languages/english1k.json').json();
		const words = await loadTypingPracticeWords(
			async (input) =>
				new Response(JSON.stringify(payload), {
					status: input === ENGLISH_1K_WORD_POOL_URL ? 200 : 404
				})
		);

		expect(payload.name).toBe('english_1k');
		expect(words).toHaveLength(1000);
		expect(new Set(words).size).toBe(1000);
		expect(words[0]).toBe('the');
		expect(words.at(-1)).toBe('universe');
	});

	test('rejects failed and malformed responses', async () => {
		await expect(
			loadTypingPracticeWords(async () => new Response(null, { status: 404 }))
		).rejects.toThrow('Unable to load typing-practice words (404)');
		await expect(
			loadTypingPracticeWords(async () => Response.json({ name: 'english_1k', words: [] }))
		).rejects.toThrow('Typing-practice word data is malformed');
	});
});

test('loads the vendored English 10k bank', async () => {
	const payload = await Bun.file('static/languages/english10k.json').json();
	const words = await loadTypingPracticeWords(async (input) => {
		expect(input).toBe('/languages/english10k.json');
		return Response.json(payload);
	}, '/languages/english10k.json');
	expect(payload.name).toBe('english_10k');
	expect(words).toHaveLength(9944);
	expect(new Set(words).size).toBe(9944);
	expect(words.every((word) => word === word.toLowerCase())).toBe(true);
	expect(words).toContain('i');
});

test('normalizes loaded words to lowercase and deduplicates', async () => {
	const words = await loadTypingPracticeWords(async () =>
		Response.json({ name: 'mixed', words: ['I', 'January', 'i', 'Apple', 'apple'] })
	);
	expect(words).toEqual(['i', 'january', 'apple']);
});
