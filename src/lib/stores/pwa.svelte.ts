interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

class PwaStore {
	offlineReady = $state(false);
	cachedCount = $state(0);
	swVersion = $state('');
	isOnline = $state(true);
	isStandalone = $state(false);
	canInstall = $state(false);
	isIos = $state(false);
	installedJustNow = $state(false);

	private deferredPrompt: BeforeInstallPromptEvent | null = null;
	private initialized = false;

	init(): void {
		if (this.initialized || typeof window === 'undefined') return;
		this.initialized = true;

		this.isOnline = navigator.onLine;
		this.isStandalone =
			window.matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;

		const ua = navigator.userAgent;
		this.isIos = /iPad|iPhone|iPod/.test(ua) && !('MSStream' in window);

		window.addEventListener('online', () => (this.isOnline = true));
		window.addEventListener('offline', () => (this.isOnline = false));

		window.addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault();
			this.deferredPrompt = e as BeforeInstallPromptEvent;
			this.canInstall = true;
		});

		window.addEventListener('appinstalled', () => {
			this.canInstall = false;
			this.isStandalone = true;
			this.installedJustNow = true;
			this.deferredPrompt = null;
		});

		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.addEventListener('message', (event) => {
				if (event.data?.type === 'OFFLINE_READY') {
					this.offlineReady = true;
					this.cachedCount = Number(event.data.cachedCount ?? 0);
					this.swVersion = String(event.data.version ?? '');
				}
			});

			void navigator.serviceWorker.ready.then((registration) => {
				const worker = navigator.serviceWorker.controller ?? registration.active;
				if (worker) {
					worker.postMessage({ type: 'GET_OFFLINE_STATUS' });
					// Mark ready even if SW activated before our message listener attached
					this.offlineReady = true;
				}
			});
		}
	}

	async promptInstall(): Promise<boolean> {
		if (!this.deferredPrompt) return false;
		await this.deferredPrompt.prompt();
		const choice = await this.deferredPrompt.userChoice;
		if (choice.outcome === 'accepted') {
			this.canInstall = false;
			this.deferredPrompt = null;
			return true;
		}
		return false;
	}
}

export const pwa = new PwaStore();
