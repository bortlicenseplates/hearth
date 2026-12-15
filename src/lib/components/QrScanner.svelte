<script lang="ts">
	import jsQR from 'jsqr';
	import { isHearthSignal } from '#lib/p2p/signal';
	import { Camera, CameraOff, ClipboardPaste } from '@lucide/svelte';
	import { onDestroy, onMount } from 'svelte';

	let {
		onScan,
		autoStart = true,
		placeholder = 'Paste Hearth pairing code (HRTH1:…)'
	}: {
		onScan: (code: string) => void | Promise<void>;
		autoStart?: boolean;
		placeholder?: string;
	} = $props();

	let videoEl = $state<HTMLVideoElement | null>(null);
	let cameraActive = $state(false);
	let cameraError = $state('');
	let manualCode = $state('');
	let scanning = $state(false);
	let showManual = $state(false);

	let stream: MediaStream | null = null;
	let rafId = 0;
	let lastScanAt = 0;
	let canvas: HTMLCanvasElement | null = null;
	let ctx: CanvasRenderingContext2D | null = null;

	async function startCamera() {
		cameraError = '';
		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
			cameraError =
				'Camera access is unavailable in this browser context (requires HTTPS or localhost). Use paste fallback below.';
			showManual = true;
			return;
		}
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				video: {
					facingMode: { ideal: 'environment' },
					width: { ideal: 1280 },
					height: { ideal: 720 }
				},
				audio: false
			});
			cameraActive = true;
			// Wait a tick for videoEl to bind
			await new Promise((r) => setTimeout(r, 30));
			if (videoEl) {
				videoEl.srcObject = stream;
				await videoEl.play();
				scanning = true;
				tickScan();
			}
		} catch (err) {
			cameraError =
				err instanceof Error
					? `Camera permission unavailable (${err.message}). You can paste a pairing code below.`
					: 'Could not start camera. You can paste a pairing code below.';
			showManual = true;
			stopCamera();
		}
	}

	function stopCamera() {
		scanning = false;
		if (rafId) {
			cancelAnimationFrame(rafId);
			rafId = 0;
		}
		if (stream) {
			for (const track of stream.getTracks()) {
				track.stop();
			}
			stream = null;
		}
		if (videoEl) {
			videoEl.srcObject = null;
		}
		cameraActive = false;
	}

	function tickScan() {
		if (!scanning) return;
		const now = performance.now();
		if (now - lastScanAt >= 110 && videoEl && videoEl.readyState >= 2) {
			lastScanAt = now;
			const w = videoEl.videoWidth;
			const h = videoEl.videoHeight;
			if (w > 0 && h > 0) {
				if (!canvas) {
					canvas = document.createElement('canvas');
					ctx = canvas.getContext('2d', { willReadFrequently: true });
				}
				// Downscale very large video frames for crisp, fast QR decoding
				const scale = Math.min(1, 720 / Math.max(w, h));
				const sw = Math.floor(w * scale);
				const sh = Math.floor(h * scale);
				if (canvas.width !== sw || canvas.height !== sh) {
					canvas.width = sw;
					canvas.height = sh;
				}
				if (ctx) {
					ctx.drawImage(videoEl, 0, 0, sw, sh);
					const imageData = ctx.getImageData(0, 0, sw, sh);
					const result = jsQR(imageData.data, sw, sh, {
						inversionAttempts: 'dontInvert'
					});
					if (result?.data && isHearthSignal(result.data)) {
						stopCamera();
						void onScan(result.data);
						return;
					}
				}
			}
		}
		rafId = requestAnimationFrame(tickScan);
	}

	function submitManual(e: Event) {
		e.preventDefault();
		const trimmed = manualCode.trim();
		if (!trimmed) return;
		stopCamera();
		void onScan(trimmed);
	}

	onMount(() => {
		if (autoStart) {
			void startCamera();
		}
	});

	onDestroy(() => {
		stopCamera();
	});
</script>

<div class="scanner-wrap">
	<div class="scanner-viewport" class:active={cameraActive}>
		{#if cameraActive}
			<video bind:this={videoEl} playsinline muted class="scanner-video"></video>
			<div class="reticle" aria-hidden="true">
				<span class="corner tl"></span>
				<span class="corner tr"></span>
				<span class="corner bl"></span>
				<span class="corner br"></span>
			</div>
			<div class="scanner-status">Point camera at partner’s QR code…</div>
		{:else}
			<div class="scanner-idle">
				<Camera size={28} />
				<p>{cameraError || 'Camera is paused'}</p>
				<button type="button" class="btn-start" onclick={startCamera}>
					<Camera size={16} /> Start Camera Scanner
				</button>
			</div>
		{/if}
	</div>

	<div class="scanner-controls">
		{#if cameraActive}
			<button type="button" class="link-btn" onclick={stopCamera}>
				<CameraOff size={14} /> Stop Camera
			</button>
		{/if}
		<button type="button" class="link-btn" onclick={() => (showManual = !showManual)}>
			<ClipboardPaste size={14} />
			{showManual ? 'Hide paste box' : 'Paste pairing code instead'}
		</button>
	</div>

	{#if showManual}
		<form class="manual-form" onsubmit={submitManual}>
			<textarea
				bind:value={manualCode}
				rows="3"
				{placeholder}
				spellcheck="false"
			></textarea>
			<button type="submit" class="btn-submit" disabled={!manualCode.trim()}>
				Use Pasted Code
			</button>
		</form>
	{/if}
</div>

<style>
	.scanner-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.scanner-viewport {
		position: relative;
		width: 100%;
		aspect-ratio: 4 / 3;
		max-height: 320px;
		background: #1c1713;
		border-radius: 16px;
		overflow: hidden;
		border: 1px solid var(--border);
		display: grid;
		place-items: center;
	}
	.scanner-video {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.reticle {
		position: absolute;
		width: 190px;
		height: 190px;
		pointer-events: none;
	}
	.corner {
		position: absolute;
		width: 26px;
		height: 26px;
		border: 3px solid #fff8f0;
	}
	.tl {
		top: 0;
		left: 0;
		border-right: none;
		border-bottom: none;
		border-top-left-radius: 8px;
	}
	.tr {
		top: 0;
		right: 0;
		border-left: none;
		border-bottom: none;
		border-top-right-radius: 8px;
	}
	.bl {
		bottom: 0;
		left: 0;
		border-right: none;
		border-top: none;
		border-bottom-left-radius: 8px;
	}
	.br {
		bottom: 0;
		right: 0;
		border-left: none;
		border-top: none;
		border-bottom-right-radius: 8px;
	}
	.scanner-status {
		position: absolute;
		bottom: 12px;
		left: 50%;
		transform: translateX(-50%);
		background: rgba(24, 19, 15, 0.78);
		color: #fff8f0;
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
		font-size: 0.8rem;
		white-space: nowrap;
	}
	.scanner-idle {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.6rem;
		padding: 1.5rem;
		color: #e6dccf;
		text-align: center;
	}
	.scanner-idle p {
		margin: 0;
		font-size: 0.85rem;
		max-width: 300px;
		line-height: 1.45;
		color: #c9bdb0;
	}
	.btn-start {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		background: var(--accent);
		color: #fff;
		border: none;
		border-radius: 10px;
		padding: 0.55rem 0.95rem;
		font-weight: 600;
		font-size: 0.86rem;
		cursor: pointer;
	}
	.scanner-controls {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		flex-wrap: wrap;
	}
	.link-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		background: none;
		border: none;
		color: var(--muted);
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
		padding: 0.25rem 0.4rem;
	}
	.link-btn:hover {
		color: var(--ink);
	}
	.manual-form {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.manual-form textarea {
		width: 100%;
		font-family: var(--font-mono);
		font-size: 0.78rem;
		padding: 0.65rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--input-bg);
		color: var(--ink);
		resize: vertical;
		box-sizing: border-box;
	}
	.btn-submit {
		align-self: flex-end;
		background: var(--ink);
		color: var(--ink-inverse);
		border: none;
		border-radius: 9px;
		padding: 0.5rem 0.95rem;
		font-weight: 600;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.btn-submit:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
</style>
