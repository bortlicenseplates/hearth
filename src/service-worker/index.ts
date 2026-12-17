import { version } from '$app/environment';
import { assets, immutable, prerendered } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE_NAME = `hearth-offline-${version}`;
const BASE_PATH = self.location.pathname.replace(/\/service-worker\.js$/, '').replace(/\/$/, '');
const SHELL_URL = `${BASE_PATH}/`;

const toScopedPath = (p: string) => {
	const clean = p.replace(/^\/+/, '');
	return `${BASE_PATH}/${clean}`;
};

// Every compiled JS/CSS bundle + static PWA asset + SPA root shell in one shot
const PRECACHE_URLS = Array.from(
	new Set([
		SHELL_URL,
		...immutable.map((item) => toScopedPath(item.path)),
		...assets.map((item) => toScopedPath(item.path)),
		...prerendered.map((item) => toScopedPath(item.path))
	])
);

const PRECACHE_SET = new Set(PRECACHE_URLS);

async function precacheApp(): Promise<number> {
	const cache = await caches.open(CACHE_NAME);
	await cache.addAll(PRECACHE_URLS);
	const keys = await cache.keys();
	return keys.length;
}

async function notifyClients(cachedCount: number): Promise<void> {
	const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
	for (const client of clients) {
		client.postMessage({
			type: 'OFFLINE_READY',
			version,
			cachedCount
		});
	}
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		precacheApp().then(() => {
			// Activate immediately so the very first visit becomes offline-capable right away
			return self.skipWaiting();
		})
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
			await self.clients.claim();
			const cache = await caches.open(CACHE_NAME);
			const cached = await cache.keys();
			await notifyClients(cached.length);
		})()
	);
});

self.addEventListener('message', (event) => {
	if (event.data?.type === 'GET_OFFLINE_STATUS') {
		event.waitUntil(
			(async () => {
				const cache = await caches.open(CACHE_NAME);
				const cached = await cache.keys();
				const source = event.source;
				if (source && 'postMessage' in source) {
					source.postMessage({
						type: 'OFFLINE_READY',
						version,
						cachedCount: cached.length
					});
				}
			})()
		);
	}
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	// 1. Pre-cached immutable bundles & static files -> instant cache-first (zero network)
	if (PRECACHE_SET.has(url.pathname)) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE_NAME);
				const cached = await cache.match(url.pathname);
				if (cached) return cached;
				const response = await fetch(request);
				if (response.ok) {
					void cache.put(url.pathname, response.clone());
				}
				return response;
			})()
		);
		return;
	}

	// 2. SPA Navigation requests (/calendar, /pair, /guide, /pair#offer=...) ->
	// Serve the cached SPA shell immediately so the app launches instantaneously even offline.
	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE_NAME);
				const cachedShell =
					(await cache.match(SHELL_URL)) ?? (await cache.match(`${BASE_PATH}/index.html`));
				if (cachedShell) {
					return cachedShell;
				}
				try {
					const networkRes = await fetch(request);
					if (networkRes.ok) {
						void cache.put(SHELL_URL, networkRes.clone());
					}
					return networkRes;
				} catch {
					return new Response('Hearth is offline and not yet cached.', {
						status: 503,
						headers: { 'content-type': 'text/plain; charset=utf-8' }
					});
				}
			})()
		);
		return;
	}

	// 3. Any other same-origin GET asset -> cache-first with network fallback & runtime cache
	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			const cached = await cache.match(request);
			if (cached) return cached;
			try {
				const response = await fetch(request);
				if (response.ok && response.type === 'basic') {
					void cache.put(request, response.clone());
				}
				return response;
			} catch {
				return new Response('', { status: 504 });
			}
		})()
	);
});
