<script lang="ts">
	import { resolve } from '$app/paths';
	import QrCodeDisplay from '#lib/components/QrCodeDisplay.svelte';
	import QrScanner from '#lib/components/QrScanner.svelte';
	import { buildShareablePairingUrl, extractSignalCode } from '#lib/p2p/signal';
	import type { PendingAnswer, PendingOffer } from '#lib/p2p/webrtc';
	import { hearth } from '#lib/stores/hearth.svelte';
	import { pwa } from '#lib/stores/pwa.svelte';
	import { onMount } from 'svelte';
	import {
		QrCode,
		ScanLine,
		ShieldCheck,
		RefreshCw,
		Unplug,
		CheckCircle2,
		AlertCircle,
		Wifi,
		GitBranch,
		Radio,
		HardDriveDownload,
		Download
	} from '@lucide/svelte';

	type Mode = 'host' | 'join';
	let mode = $state<Mode>('host');

	// Host flow state
	let hostStep = $state<'idle' | 'showing-offer' | 'scanning-answer' | 'done'>('idle');
	let pendingOffer = $state<PendingOffer | null>(null);

	// Join flow state
	let joinStep = $state<'scanning-offer' | 'generating-answer' | 'showing-answer'>('scanning-offer');
	let pendingAnswer = $state<PendingAnswer | null>(null);

	let busy = $state(false);
	let errorMsg = $state('');
	let successMsg = $state('');
	let offerQrValue = $derived(
		pendingOffer
			? typeof window !== 'undefined'
				? buildShareablePairingUrl(
						new URL(resolve('/pair'), window.location.href).href,
						pendingOffer.qrCodePayload,
						'offer'
					)
				: pendingOffer.qrCodePayload
			: ''
	);

	onMount(() => {
		const fromUrl = extractSignalCode(window.location.href);
		if (fromUrl) {
			// Clear hash/query immediately so refreshing doesn't replay a stale offer
			window.history.replaceState(null, '', window.location.pathname);
			mode = 'join';
			joinStep = 'generating-answer';
			void handleJoinScannedOffer(fromUrl, true);
		}
	});

	function switchMode(next: Mode) {
		mode = next;
		errorMsg = '';
		successMsg = '';
	}

	async function startHostOffer() {
		busy = true;
		errorMsg = '';
		successMsg = '';
		try {
			pendingOffer = await hearth.createPairingOffer();
			hostStep = 'showing-offer';
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Failed to create WebRTC offer.';
		} finally {
			busy = false;
		}
	}

	async function handleHostScannedAnswer(code: string) {
		if (!pendingOffer) return;
		busy = true;
		errorMsg = '';
		try {
			await hearth.completePairingWithAnswer(pendingOffer.connectionId, code);
			hostStep = 'done';
			successMsg =
				'Handshake accepted! Direct WebRTC connection is opening and syncing consensus state…';
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Invalid Answer QR code.';
			hostStep = 'scanning-answer';
		} finally {
			busy = false;
		}
	}

	async function handleJoinScannedOffer(code: string, fromCameraLink = false) {
		busy = true;
		errorMsg = '';
		successMsg = '';
		try {
			pendingAnswer = await hearth.acceptPairingOffer(code);
			joinStep = 'showing-answer';
			if (fromCameraLink) {
				successMsg = `Opened from ${pendingAnswer.remoteName}’s pairing QR! Show this Answer QR back to finish connecting.`;
			}
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Invalid Offer QR code.';
			joinStep = 'scanning-offer';
		} finally {
			busy = false;
		}
	}

	function resetFlow() {
		hostStep = 'idle';
		pendingOffer = null;
		joinStep = 'scanning-offer';
		pendingAnswer = null;
		errorMsg = '';
		successMsg = '';
	}

	function toggleLanOnly(e: Event) {
		const checked = (e.currentTarget as HTMLInputElement).checked;
		hearth.setOfflineLanOnly(checked);
	}
</script>

<section class="pair-head">
	<div>
		<h1>Pair Devices via QR WebRTC</h1>
		<p>
			Zero servers, zero accounts. Scan each other’s QR codes to open a direct peer-to-peer WebRTC
			tunnel and bring your family feed into verifiable consensus.
		</p>
	</div>

	<label class="lan-toggle" title="Skip STUN entirely when pairing on the same local Wi-Fi">
		<input type="checkbox" checked={hearth.offlineLanOnly} onchange={toggleLanOnly} />
		<span>Offline LAN Only (No STUN)</span>
	</label>
</section>

<div class="pair-grid">
	<section class="wizard-card">
		<div class="mode-tabs" role="tablist">
			<button
				type="button"
				role="tab"
				aria-selected={mode === 'host'}
				class="mode-tab"
				class:active={mode === 'host'}
				onclick={() => switchMode('host')}
			>
				<QrCode size={16} /> 1. Show My QR
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={mode === 'join'}
				class="mode-tab"
				class:active={mode === 'join'}
				onclick={() => switchMode('join')}
			>
				<ScanLine size={16} /> 2. Scan Partner’s QR
			</button>
		</div>

		{#if errorMsg}
			<div class="alert alert-error">
				<AlertCircle size={16} />
				<span>{errorMsg}</span>
			</div>
		{/if}
		{#if successMsg}
			<div class="alert alert-ok">
				<CheckCircle2 size={16} />
				<span>{successMsg}</span>
			</div>
		{/if}

		{#if mode === 'host'}
			{#if hostStep === 'idle'}
				<div class="step-box">
					<h3>Start a direct P2P pairing</h3>
					<p>
						Tap below to generate a single QR code that both <strong>opens Hearth</strong> and
						carries your encrypted WebRTC offer. Your partner can scan it with their
						<strong>phone’s regular camera</strong> (or inside Hearth), then show you their reply QR.
					</p>
					<button
						type="button"
						class="primary-btn"
						onclick={startHostOffer}
						disabled={busy}
					>
						<QrCode size={17} /> {busy ? 'Gathering ICE Candidates…' : 'Generate My Pairing QR'}
					</button>
				</div>
			{:else if hostStep === 'showing-offer' && pendingOffer}
				<div class="step-box">
					<QrCodeDisplay
						value={offerQrValue}
						label="Step 1 · Partner scans with Camera or Hearth"
						hint="Scanning with their phone’s Camera app opens Hearth directly and generates their Answer QR automatically."
					/>
					<div class="step-actions">
						<button
							type="button"
							class="primary-btn"
							onclick={() => (hostStep = 'scanning-answer')}
						>
							<ScanLine size={17} /> Next: Scan Partner’s Answer QR
						</button>
						<button type="button" class="ghost-btn" onclick={resetFlow}>Start Over</button>
					</div>
				</div>
			{:else if hostStep === 'scanning-answer'}
				<div class="step-box">
					<h3>Step 2 · Scan Partner’s Answer QR</h3>
					<p>Point your camera at the Answer QR shown on your partner’s device to connect.</p>
					<QrScanner
						onScan={handleHostScannedAnswer}
						placeholder="Paste partner's Answer code (HRTH1:…)"
					/>
					<button
						type="button"
						class="ghost-btn"
						onclick={() => (hostStep = 'showing-offer')}
					>
						Back to My Offer QR
					</button>
				</div>
			{:else if hostStep === 'done'}
				<div class="step-box">
					<CheckCircle2 size={32} color="var(--sage)" />
					<h3>Pairing Handshake Complete</h3>
					<p>Watch the Active Peers panel on the right for live WebRTC sync & consensus status.</p>
					<button type="button" class="ghost-btn" onclick={resetFlow}>Pair Another Device</button>
				</div>
			{/if}
		{:else}
			{#if joinStep === 'generating-answer'}
				<div class="step-box">
					<h3>Preparing your Answer QR…</h3>
					<p>
						Reading your partner’s WebRTC offer from the pairing link and gathering local ICE
						candidates. No server involved!
					</p>
				</div>
			{:else if joinStep === 'scanning-offer'}
				<div class="step-box">
					<h3>Step 1 · Scan Partner’s Offer QR</h3>
					<p>
						Scan the QR code displayed on your partner’s screen. We’ll immediately generate your
						Answer QR.
					</p>
					<QrScanner
						onScan={handleJoinScannedOffer}
						placeholder="Paste partner's pairing link or code (https://… or HRTH1:…)"
					/>
				</div>
			{:else if joinStep === 'showing-answer' && pendingAnswer}
				<div class="step-box">
					<QrCodeDisplay
						value={pendingAnswer.qrCodePayload}
						label="Step 2 · Show this Answer QR to {pendingAnswer.remoteName}"
						hint="As soon as they scan this code, your devices connect directly peer-to-peer and sync!"
					/>
					<button type="button" class="ghost-btn" onclick={resetFlow}>
						Scan a Different QR
					</button>
				</div>
			{/if}
		{/if}
	</section>

	<aside class="status-col">
		<div class="panel">
			<div class="panel-head">
				<h3><Wifi size={16} /> Active WebRTC Peers</h3>
				{#if hearth.connectedCount > 0}
					<button type="button" class="mini-btn" onclick={() => hearth.triggerSyncNow()}>
						<RefreshCw size={13} /> Re-Sync
					</button>
				{/if}
			</div>

			{#if hearth.activePeers.length === 0}
				<p class="empty-note">No active WebRTC sessions yet. Pair with your partner using QR codes.</p>
			{:else}
				<ul class="peer-list">
					{#each hearth.activePeers as peer (peer.connectionId)}
						<li>
							<div class="peer-info">
								<span class="peer-dot state-{peer.state}"></span>
								<div>
									<strong>{peer.displayName}</strong>
									<small>
										{peer.state === 'connected'
											? 'Direct WebRTC P2P'
											: peer.state === 'connecting'
												? 'Waiting for handshake…'
												: peer.state}
										{#if peer.nodeId}
											· {peer.nodeId.slice(0, 8)}
										{/if}
									</small>
								</div>
							</div>
							<button
								type="button"
								class="disconnect-btn"
								onclick={() => hearth.disconnectPeer(peer.connectionId)}
								title="Disconnect peer"
							>
								<Unplug size={14} />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>

		<div class="panel">
			<div class="panel-head">
				<h3><ShieldCheck size={16} /> Feed Consensus State</h3>
				<span class="badge" class:ok={hearth.consensus.inConsensus}>
					{hearth.consensus.inConsensus ? 'In Consensus' : 'Local / Pending'}
				</span>
			</div>

			<dl class="kv-grid">
				<div>
					<dt>Epoch</dt>
					<dd>#{hearth.consensus.latestCheckpoint?.epoch ?? 0}</dd>
				</div>
				<div>
					<dt>Verified Ops</dt>
					<dd>{hearth.consensus.opCount}</dd>
				</div>
				<div>
					<dt>Uncommitted</dt>
					<dd>{hearth.consensus.uncommittedCount}</dd>
				</div>
				<div>
					<dt>DAG Heads</dt>
					<dd>{hearth.consensus.heads.length}</dd>
				</div>
			</dl>

			<div class="hash-box">
				<span>Deterministic State Root (SHA-256)</span>
				<code>{hearth.consensus.stateRoot || '—'}</code>
			</div>

			{#if hearth.consensus.latestCheckpoint}
				<div class="voters-box">
					<span>Signed Consensus Quorum</span>
					<div class="voter-chips">
						{#each Object.values(hearth.consensus.latestCheckpoint.votes) as vote}
							<span class="voter-chip">
								<CheckCircle2 size={12} /> {vote.voterName} ({vote.voterId.slice(0, 6)})
							</span>
						{/each}
					</div>
				</div>
			{/if}
		</div>

		<div class="panel">
			<div class="panel-head">
				<h3><HardDriveDownload size={16} /> Offline App (PWA)</h3>
				<span class="badge" class:ok={pwa.offlineReady}>
					{pwa.offlineReady ? 'Offline Ready' : 'Caching…'}
				</span>
			</div>
			<p class="empty-note">
				{#if pwa.offlineReady}
					All app files{pwa.cachedCount > 0 ? ` (${pwa.cachedCount} cached)` : ''} are saved locally
					on this device. You can keep using Hearth and pairing over local Wi-Fi even if the host
					goes completely offline.
				{:else}
					Downloading the full app bundle into your browser’s offline cache…
				{/if}
			</p>
			{#if pwa.canInstall && !pwa.isStandalone}
				<button type="button" class="install-card-btn" onclick={() => pwa.promptInstall()}>
					<Download size={15} /> Install Hearth to Home Screen
				</button>
			{:else if pwa.isIos && !pwa.isStandalone}
				<p class="ios-hint">
					On iPhone/iPad: tap <strong>Share</strong> → <strong>Add to Home Screen</strong> to keep
					Hearth as a standalone offline app.
				</p>
			{:else if pwa.isStandalone}
				<p class="ios-hint">Running as an installed standalone PWA.</p>
			{/if}
		</div>

		<div class="panel">
			<div class="panel-head">
				<h3><Radio size={16} /> Live Sync & Consensus Log</h3>
			</div>
			{#if hearth.syncLogs.length === 0}
				<p class="empty-note">Sync events and consensus checkpoints will appear here.</p>
			{:else}
				<ul class="log-list">
					{#each hearth.syncLogs.slice(0, 10) as item (item.id)}
						<li>
							<time>{new Date(item.time).toLocaleTimeString()}</time>
							<span>{item.message}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</aside>
</div>

{#if hearth.allOps.length > 0}
	<section class="dag-panel">
		<div class="panel-head">
			<h3><GitBranch size={16} /> Recent Merkle-DAG Operations ({hearth.allOps.length})</h3>
			<span class="muted-sm">Every edit is ECDSA P-256 signed & causally linked</span>
		</div>
		<div class="op-table-wrap">
			<table class="op-table">
				<thead>
					<tr>
						<th>Op Hash</th>
						<th>Author</th>
						<th>Action</th>
						<th>Parents</th>
						<th>Status</th>
					</tr>
				</thead>
				<tbody>
					{#each hearth.allOps.slice(-12).reverse() as op (op.id)}
						{@const isAgreed =
							hearth.consensus.latestCheckpoint?.agreedOpIds.includes(op.id) ?? false}
						<tr>
							<td><code>{op.id.slice(0, 10)}</code></td>
							<td>{op.authorName}</td>
							<td><code>{op.payload.type}</code></td>
							<td>
								{#if op.parents.length === 0}
									<span class="muted-sm">genesis</span>
								{:else}
									<code>{op.parents.map((p) => p.slice(0, 6)).join(', ')}</code>
								{/if}
							</td>
							<td>
								<span class="op-state" class:agreed={isAgreed}>
									{isAgreed ? 'Agreed' : 'Local'}
								</span>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

<style>
	.pair-head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.25rem;
		flex-wrap: wrap;
	}
	.pair-head h1 {
		margin: 0 0 0.25rem;
		font-family: var(--font-serif);
		font-size: 1.9rem;
	}
	.pair-head p {
		margin: 0;
		color: var(--muted);
		font-size: 0.92rem;
		max-width: 580px;
		line-height: 1.5;
	}
	.lan-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.45rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--ink);
		cursor: pointer;
	}
	.pair-grid {
		display: grid;
		grid-template-columns: 1.15fr 1fr;
		gap: 1.15rem;
		align-items: start;
	}
	@media (max-width: 820px) {
		.pair-grid {
			grid-template-columns: 1fr;
		}
	}
	.wizard-card,
	.panel,
	.dag-panel {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 18px;
		padding: 1.2rem;
		box-shadow: var(--shadow-xs);
	}
	.mode-tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.4rem;
		background: var(--surface-alt);
		padding: 4px;
		border-radius: 12px;
		margin-bottom: 1rem;
	}
	.mode-tab {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		padding: 0.55rem 0.75rem;
		border: none;
		border-radius: 9px;
		background: transparent;
		color: var(--muted);
		font-weight: 650;
		font-size: 0.85rem;
		cursor: pointer;
	}
	.mode-tab.active {
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 1px 3px rgba(36, 29, 23, 0.08);
	}
	.alert {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.65rem 0.85rem;
		border-radius: 10px;
		font-size: 0.84rem;
		margin-bottom: 0.85rem;
	}
	.alert-error {
		background: var(--tint-danger-bg);
		color: var(--danger);
	}
	.alert-ok {
		background: var(--tint-ok-bg);
		color: var(--tint-ok-fg);
	}
	.step-box {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.step-box h3 {
		margin: 0;
		font-family: var(--font-serif);
		font-size: 1.2rem;
	}
	.step-box p {
		margin: 0;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 1.5;
	}
	.step-actions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.primary-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		padding: 0.7rem 1.1rem;
		border-radius: 12px;
		border: none;
		background: var(--accent);
		color: #fff;
		font-weight: 650;
		font-size: 0.9rem;
		cursor: pointer;
	}
	.primary-btn:disabled {
		opacity: 0.6;
		cursor: wait;
	}
	.ghost-btn {
		padding: 0.5rem 0.9rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: transparent;
		color: var(--muted);
		font-weight: 600;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.ghost-btn:hover {
		color: var(--ink);
		background: var(--surface-alt);
	}
	.status-col {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.panel-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}
	.panel-head h3 {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-family: var(--font-serif);
		font-size: 1.05rem;
	}
	.mini-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.3rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		font-size: 0.76rem;
		font-weight: 600;
		cursor: pointer;
	}
	.empty-note {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.peer-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.peer-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.55rem 0.75rem;
		border-radius: 11px;
		background: var(--surface-alt);
	}
	.peer-info {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.peer-info strong {
		display: block;
		font-size: 0.88rem;
	}
	.peer-info small {
		font-size: 0.74rem;
		color: var(--muted);
	}
	.peer-dot {
		width: 9px;
		height: 9px;
		border-radius: 999px;
		background: var(--ochre);
	}
	.peer-dot.state-connected {
		background: var(--sage);
	}
	.peer-dot.state-failed,
	.peer-dot.state-disconnected {
		background: var(--danger);
	}
	.disconnect-btn {
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
		padding: 0.3rem;
	}
	.disconnect-btn:hover {
		color: var(--danger);
	}
	.badge {
		font-size: 0.72rem;
		font-weight: 700;
		padding: 0.18rem 0.55rem;
		border-radius: 999px;
		background: var(--tint-warn-bg);
		color: var(--tint-warn-fg);
	}
	.badge.ok {
		background: var(--tint-ok-bg);
		color: var(--tint-ok-fg);
	}
	.kv-grid {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 0.5rem;
		margin: 0 0 0.75rem;
	}
	.kv-grid div {
		background: var(--surface-alt);
		padding: 0.5rem;
		border-radius: 10px;
		text-align: center;
	}
	.kv-grid dt {
		font-size: 0.68rem;
		text-transform: uppercase;
		color: var(--muted);
		font-weight: 650;
	}
	.kv-grid dd {
		margin: 0.15rem 0 0;
		font-weight: 700;
		font-size: 0.95rem;
		font-family: var(--font-mono);
	}
	.hash-box {
		background: var(--surface-alt);
		border-radius: 10px;
		padding: 0.55rem 0.75rem;
		margin-bottom: 0.7rem;
	}
	.hash-box span,
	.voters-box span {
		display: block;
		font-size: 0.7rem;
		text-transform: uppercase;
		font-weight: 700;
		color: var(--muted);
		margin-bottom: 0.25rem;
	}
	.hash-box code {
		font-family: var(--font-mono);
		font-size: 0.72rem;
		word-break: break-all;
		color: var(--ink);
	}
	.voter-chips {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.voter-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		background: var(--tint-ok-bg);
		color: var(--tint-ok-fg);
		padding: 0.2rem 0.55rem;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 600;
	}
	.install-card-btn {
		margin-top: 0.7rem;
		width: 100%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		padding: 0.55rem 0.9rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: #fff;
		font-size: 0.84rem;
		font-weight: 650;
		cursor: pointer;
	}
	.ios-hint {
		margin: 0.65rem 0 0;
		font-size: 0.8rem;
		color: var(--muted);
		line-height: 1.45;
		padding: 0.55rem 0.7rem;
		border-radius: 9px;
		background: var(--surface-alt);
	}
	.log-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		max-height: 180px;
		overflow-y: auto;
	}
	.log-list li {
		font-size: 0.78rem;
		display: flex;
		gap: 0.5rem;
		color: var(--ink);
	}
	.log-list time {
		font-family: var(--font-mono);
		color: var(--muted);
		flex-shrink: 0;
	}
	.dag-panel {
		margin-top: 1.25rem;
	}
	.muted-sm {
		font-size: 0.78rem;
		color: var(--muted);
	}
	.op-table-wrap {
		overflow-x: auto;
	}
	.op-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.82rem;
	}
	.op-table th,
	.op-table td {
		text-align: left;
		padding: 0.5rem 0.6rem;
		border-bottom: 1px solid var(--border);
	}
	.op-table th {
		font-size: 0.72rem;
		text-transform: uppercase;
		color: var(--muted);
	}
	.op-table code {
		font-family: var(--font-mono);
		font-size: 0.77rem;
	}
	.op-state {
		font-size: 0.72rem;
		font-weight: 650;
		padding: 0.12rem 0.45rem;
		border-radius: 999px;
		background: var(--tint-warn-bg);
		color: var(--tint-warn-fg);
	}
	.op-state.agreed {
		background: var(--tint-ok-bg);
		color: var(--tint-ok-fg);
	}
</style>
