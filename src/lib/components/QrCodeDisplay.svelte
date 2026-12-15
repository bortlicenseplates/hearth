<script lang="ts">
	import QRCode from 'qrcode';
	import { Copy, Check, Share2 } from '@lucide/svelte';

	let {
		value,
		label = 'Scan this QR code',
		hint = ''
	}: {
		value: string;
		label?: string;
		hint?: string;
	} = $props();

	let svgMarkup = $state('');
	let errorMsg = $state('');
	let copied = $state(false);
	let isUrl = $derived(/^https?:\/\//i.test(value));
	let canNativeShare = $derived(
		typeof navigator !== 'undefined' && typeof navigator.share === 'function' && isUrl
	);

	$effect(() => {
		const payload = value;
		if (!payload) {
			svgMarkup = '';
			return;
		}
		let cancelled = false;
		QRCode.toString(payload, {
			type: 'svg',
			errorCorrectionLevel: 'L',
			margin: 2,
			color: {
				dark: '#1f1914',
				light: '#ffffff'
			}
		})
			.then((svg) => {
				if (!cancelled) {
					svgMarkup = svg;
					errorMsg = '';
				}
			})
			.catch((err) => {
				if (!cancelled) {
					errorMsg = err instanceof Error ? err.message : 'Failed to render QR code';
				}
			});

		return () => {
			cancelled = true;
		};
	});

	async function copyCode() {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
			setTimeout(() => (copied = false), 1800);
		} catch {
			// fallback ignored
		}
	}

	async function shareLink() {
		try {
			await navigator.share({
				title: 'Join Hearth Family Planner',
				text: 'Open Hearth and connect directly peer-to-peer:',
				url: value
			});
		} catch {
			// user dismissed share sheet
		}
	}
</script>

<div class="qr-card">
	<div class="qr-header">
		<span class="qr-label">{label}</span>
		<span class="qr-size">{value.length} chars</span>
	</div>

	{#if errorMsg}
		<div class="qr-error">{errorMsg}</div>
	{:else if svgMarkup}
		<div class="qr-box" aria-label={label}>
			{@html svgMarkup}
		</div>
	{:else}
		<div class="qr-loading">Generating QR…</div>
	{/if}

	{#if hint}
		<p class="qr-hint">{hint}</p>
	{/if}

	<div class="qr-actions">
		{#if canNativeShare}
			<button type="button" class="copy-btn share-btn" onclick={shareLink}>
				<Share2 size={15} /> Share App + Pairing Link
			</button>
		{/if}
		<button type="button" class="copy-btn" onclick={copyCode}>
			{#if copied}
				<Check size={15} /> {isUrl ? 'Copied Pairing Link' : 'Copied Pairing Code'}
			{:else}
				<Copy size={15} /> {isUrl ? 'Copy Pairing Link' : 'Copy Code (Fallback)'}
			{/if}
		</button>
	</div>
</div>

<style>
	.qr-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		padding: 1.15rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 16px;
	}
	.qr-header {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.qr-label {
		font-weight: 650;
		font-size: 0.92rem;
		color: var(--ink);
	}
	.qr-size {
		font-family: var(--font-mono);
		font-size: 0.74rem;
		color: var(--muted);
		background: var(--surface-alt);
		padding: 0.15rem 0.45rem;
		border-radius: 999px;
	}
	.qr-box {
		width: min(300px, 100%);
		aspect-ratio: 1 / 1;
		background: #ffffff;
		padding: 10px;
		border-radius: 14px;
		border: 1px solid var(--border);
		box-shadow: 0 4px 18px rgba(36, 29, 23, 0.06);
	}
	.qr-box :global(svg) {
		width: 100%;
		height: 100%;
		display: block;
	}
	.qr-loading,
	.qr-error {
		width: min(300px, 100%);
		aspect-ratio: 1 / 1;
		display: grid;
		place-items: center;
		background: var(--surface-alt);
		border-radius: 14px;
		color: var(--muted);
		font-size: 0.9rem;
		padding: 1rem;
		text-align: center;
	}
	.qr-error {
		color: var(--danger);
	}
	.qr-hint {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
		text-align: center;
		max-width: 340px;
		line-height: 1.45;
	}
	.qr-actions {
		display: flex;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.share-btn {
		background: var(--accent) !important;
		border-color: var(--accent) !important;
		color: #fff !important;
	}
	.copy-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.85rem;
		font-size: 0.82rem;
		font-weight: 600;
		border-radius: 9px;
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		cursor: pointer;
	}
	.copy-btn:hover {
		background: var(--surface-hover);
	}
</style>
