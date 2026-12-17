import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BUILD_DIR = 'build';
const INDEX = join(BUILD_DIR, 'index.html');

// Disable Jekyll so _app/ directory is served by GitHub Pages
writeFileSync(join(BUILD_DIR, '.nojekyll'), '');

// SPA fallback for unknown routes
copyFileSync(INDEX, join(BUILD_DIR, '404.html'));

// Pre-create direct route entrypoints so GitHub Pages returns HTTP 200
// (especially important for QR links like /hearth/pair#offer=...)
for (const route of ['pair', 'calendar', 'guide']) {
	const dir = join(BUILD_DIR, route);
	mkdirSync(dir, { recursive: true });
	copyFileSync(INDEX, join(dir, 'index.html'));
}

console.log('Prepared GitHub Pages static bundle (.nojekyll, 404.html, route entrypoints).');
