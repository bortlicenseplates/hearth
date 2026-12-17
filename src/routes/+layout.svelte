<script lang="ts">
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { hearth } from '#lib/stores/hearth.svelte';
	import { pwa } from '#lib/stores/pwa.svelte';
	import { onMount } from 'svelte';
	import {
		Flame,
		Home,
		Calendar,
		QrCode,
		BookOpen,
		ShieldCheck,
		WifiOff,
		User,
		Check,
		Download
	} from '@lucide/svelte';

	let { children } = $props();

	let editingProfile = $state(false);
	let nameDraft = $state('');
	let colorDraft = $state('#c45d3a');

	const PROFILE_COLORS = ['#c45d3a', '#3f7352', '#b87d28', '#7d4e6d', '#4b6584'];

	onMount(() => {
		pwa.init();
		void hearth.init();
	});

	function openProfileEdit() {
		nameDraft = hearth.identity?.displayName ?? 'Me';
		colorDraft = hearth.identity?.avatarColor ?? '#c45d3a';
		editingProfile = !editingProfile;
	}

	async function saveProfile(e: Event) {
		e.preventDefault();
		await hearth.updateProfile(nameDraft, colorDraft);
		editingProfile = false;
	}

	let routeId = $derived(page.route.id ?? '/');
</script>

<div class="shell">
	<header class="topbar">
		<div class="topbar-inner">
			<a href={resolve('/')} class="brand">
				<span class="brand-mark"><Flame size={18} /></span>
				<div class="brand-text">
					<strong>Hearth</strong>
					<span>Local-First Family Space</span>
				</div>
			</a>

			<nav class="nav" aria-label="Primary">
				<a href={resolve('/')} class="nav-link" class:active={routeId === '/'}>
					<Home size={16} /> <span>Feed</span>
				</a>
				<a
					href={resolve('/calendar')}
					class="nav-link"
					class:active={routeId === '/calendar'}
				>
					<Calendar size={16} /> <span>Calendar</span>
				</a>
				<a href={resolve('/pair')} class="nav-link" class:active={routeId === '/pair'}>
					<QrCode size={16} /> <span>Pair</span>
					{#if hearth.connectedCount > 0}
						<span class="live-dot" title="{hearth.connectedCount} connected over WebRTC"></span>
					{/if}
				</a>
				<a href={resolve('/guide')} class="nav-link" class:active={routeId === '/guide'}>
					<BookOpen size={16} /> <span>Guide</span>
				</a>
			</nav>

			<div class="topbar-right">
				{#if pwa.canInstall && !pwa.isStandalone}
					<button
						type="button"
						class="install-pill"
						onclick={() => pwa.promptInstall()}
						title="Install Hearth as an offline app"
					>
						<Download size={14} />
						<span class="pill-text">Install</span>
					</button>
				{/if}

				<a
					href={resolve('/pair')}
					class="status-pill"
					class:consensus={hearth.consensus.inConsensus}
					class:connected={hearth.connectedCount > 0}
					title="Inspect WebRTC P2P connection and feed consensus"
				>
					{#if hearth.consensus.inConsensus}
						<ShieldCheck size={14} />
						<span class="pill-text">Consensus · E{hearth.consensus.latestCheckpoint?.epoch}</span>
					{:else if hearth.connectedCount > 0}
						<ShieldCheck size={14} />
						<span class="pill-text">{hearth.connectedCount} P2P Live</span>
					{:else}
						<WifiOff size={14} />
						<span class="pill-text">Local Only</span>
					{/if}
				</a>

				<div class="profile-wrap">
					<button
						type="button"
						class="profile-btn"
						onclick={openProfileEdit}
						title="Set your display name"
					>
						<span
							class="avatar"
							style="background: {hearth.identity?.avatarColor ?? '#c45d3a'}"
						>
							{(hearth.identity?.displayName ?? 'M').slice(0, 1).toUpperCase()}
						</span>
						<span class="profile-name">{hearth.identity?.displayName ?? 'Me'}</span>
					</button>

					{#if editingProfile}
						<form class="profile-popover" onsubmit={saveProfile}>
							<div class="pop-title"><User size={14} /> Your Device Identity</div>
							<input type="text" bind:value={nameDraft} placeholder="Your name (e.g. James)" maxlength="28" />
							<div class="color-dots">
								{#each PROFILE_COLORS as c}
									<button
										type="button"
										class="cdot"
										class:active={colorDraft === c}
										style="background: {c}"
										onclick={() => (colorDraft = c)}
										aria-label="Choose avatar color"
									></button>
								{/each}
							</div>
							<div class="node-id">ID: {hearth.identity?.nodeId}</div>
							<button type="submit" class="save-pop">
								<Check size={14} /> Save Profile
							</button>
						</form>
					{/if}
				</div>
			</div>
		</div>
	</header>

	<main class="main">
		{#if hearth.ready}
			{@render children()}
		{:else}
			<div class="booting">Opening your local Hearth vault…</div>
		{/if}
	</main>
</div>

<style>
	.shell {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
	}
	.topbar {
		position: sticky;
		top: 0;
		z-index: 40;
		background: var(--topbar-bg);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--border);
	}
	.topbar-inner {
		max-width: 980px;
		margin: 0 auto;
		padding: 0.7rem 1.1rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.brand-mark {
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background: var(--accent);
		color: #fff8f0;
		display: grid;
		place-items: center;
		box-shadow: 0 2px 8px rgba(196, 93, 58, 0.25);
	}
	.brand-text {
		display: flex;
		flex-direction: column;
		line-height: 1.1;
	}
	.brand-text strong {
		font-family: var(--font-serif);
		font-size: 1.15rem;
		letter-spacing: -0.01em;
	}
	.brand-text span {
		font-size: 0.7rem;
		color: var(--muted);
	}
	.nav {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		background: var(--surface-alt);
		padding: 3px;
		border-radius: 12px;
		border: 1px solid var(--border);
	}
	.nav-link {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.38rem;
		padding: 0.42rem 0.78rem;
		border-radius: 9px;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--muted);
		transition: all 0.14s ease;
	}
	.nav-link:hover {
		color: var(--ink);
	}
	.nav-link.active {
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 1px 3px rgba(36, 29, 23, 0.08);
	}
	.live-dot {
		width: 7px;
		height: 7px;
		border-radius: 999px;
		background: var(--sage);
		box-shadow: 0 0 0 2px rgba(63, 115, 82, 0.25);
	}
	.topbar-right {
		display: flex;
		align-items: center;
		gap: 0.55rem;
	}
	.install-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.36rem 0.7rem;
		border-radius: 999px;
		font-size: 0.76rem;
		font-weight: 650;
		background: var(--accent);
		border: 1px solid var(--accent);
		color: #fff;
		cursor: pointer;
	}
	.install-pill:hover {
		background: var(--accent-dark);
	}
	.status-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.36rem 0.7rem;
		border-radius: 999px;
		font-size: 0.76rem;
		font-weight: 650;
		background: var(--surface-alt);
		border: 1px solid var(--border-strong);
		color: var(--muted);
	}
	.status-pill.connected {
		background: var(--tint-plan-bg);
		border-color: var(--accent);
		color: var(--tint-plan-fg);
	}
	.status-pill.consensus {
		background: var(--tint-ok-bg);
		border-color: var(--tint-ok-border);
		color: var(--tint-ok-fg);
	}
	.profile-wrap {
		position: relative;
	}
	.profile-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.25rem 0.65rem 0.25rem 0.28rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--ink);
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
	}
	.avatar {
		width: 24px;
		height: 24px;
		border-radius: 999px;
		color: #fff;
		font-size: 0.76rem;
		font-weight: 700;
		display: grid;
		place-items: center;
	}
	.profile-popover {
		position: absolute;
		right: 0;
		top: calc(100% + 8px);
		width: 230px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
		box-shadow: var(--shadow-sm);
		padding: 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		z-index: 50;
	}
	.pop-title {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--muted);
	}
	.profile-popover input {
		padding: 0.48rem 0.65rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--input-bg);
		color: var(--ink);
		font-size: 0.88rem;
	}
	.color-dots {
		display: flex;
		gap: 0.45rem;
	}
	.cdot {
		width: 22px;
		height: 22px;
		border-radius: 999px;
		border: 2px solid transparent;
		cursor: pointer;
	}
	.cdot.active {
		border-color: var(--ink);
		transform: scale(1.1);
	}
	.node-id {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		color: var(--muted);
	}
	.save-pop {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		padding: 0.45rem;
		border-radius: 8px;
		border: none;
		background: var(--ink);
		color: var(--ink-inverse);
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
	}
	.main {
		max-width: 980px;
		width: 100%;
		margin: 0 auto;
		padding: 1.4rem 1.1rem 3.5rem;
		flex: 1;
	}
	.booting {
		text-align: center;
		padding: 4rem 1rem;
		color: var(--muted);
		font-family: var(--font-serif);
		font-size: 1.1rem;
	}
	@media (max-width: 720px) {
		.brand-text span,
		.pill-text,
		.profile-name {
			display: none;
		}
		.nav {
			order: 3;
			width: 100%;
			justify-content: space-between;
		}
		.nav-link {
			flex: 1;
			justify-content: center;
			padding: 0.45rem 0.4rem;
		}
	}
</style>
