import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { devSyncPlugin } from './bin/dev-sync-plugin.js';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit(), devSyncPlugin()]
});
