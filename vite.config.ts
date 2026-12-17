import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		mdsvex({
			extensions: ['.svx', '.md'],
			smart_punctuation: true,
			heading_ids: true
		}),
		sveltekit({
			extensions: ['.svelte', '.svx', '.md'],
			paths: {
				base: (process.env.BASE_PATH || '') as '' | `/${string}`
			},
			adapter: adapter({
				pages: 'build',
				assets: 'build',
				fallback: 'index.html',
				precompress: false,
				strict: false
			})
		})
	],
	server: {
		allowedHosts: ['.ts.net']
	},
	preview: {
		allowedHosts: ['.ts.net']
	},
	test: {
		include: ['src/**/*.{test,spec}.{js,ts}'],
		environment: 'node'
	}
});
