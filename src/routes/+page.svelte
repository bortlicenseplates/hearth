<script lang="ts">
	import { resolve } from '$app/paths';
	import EntryComposer from '#lib/components/EntryComposer.svelte';
	import FeedCard from '#lib/components/FeedCard.svelte';
	import type { EntryKind, FeedEntry } from '#lib/consensus/types';
	import { hearth } from '#lib/stores/hearth.svelte';
	import { Plus, Search, QrCode, Sparkles, BookOpen } from '@lucide/svelte';

	let filter = $state<'all' | EntryKind>('all');
	let search = $state('');
	let composerOpen = $state(false);
	let editingEntry = $state<FeedEntry | null>(null);
	let initialKind = $state<EntryKind>('idea');

	let filteredEntries = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return hearth.entries.filter((entry) => {
			if (filter !== 'all' && entry.kind !== filter) return false;
			if (!q) return true;
			return (
				entry.title.toLowerCase().includes(q) ||
				entry.body.toLowerCase().includes(q) ||
				entry.tags.some((t) => t.includes(q)) ||
				(entry.location?.toLowerCase().includes(q) ?? false)
			);
		});
	});

	let counts = $derived({
		all: hearth.entries.length,
		idea: hearth.entries.filter((e) => e.kind === 'idea').length,
		plan: hearth.entries.filter((e) => e.kind === 'plan').length,
		event: hearth.entries.filter((e) => e.kind === 'event').length,
		note: hearth.entries.filter((e) => e.kind === 'note').length
	});

	function openNew(kind: EntryKind = 'idea') {
		editingEntry = null;
		initialKind = kind;
		composerOpen = true;
	}

	function openEdit(entry: FeedEntry) {
		editingEntry = entry;
		composerOpen = true;
	}
</script>

<section class="hero">
	<div class="hero-copy">
		<h1>Family Feed</h1>
		<p>
			Ideas, weekend plans, dates, and notes — stored privately on your device and synced directly
			with your partner over QR WebRTC.
		</p>
	</div>
	<button type="button" class="new-btn" onclick={() => openNew('idea')}>
		<Plus size={18} /> New Entry
	</button>
</section>

<section class="controls">
	<div class="filter-row" role="tablist" aria-label="Filter feed">
		{#each ([
			['all', 'All'],
			['idea', 'Ideas'],
			['plan', 'Plans'],
			['event', 'Events'],
			['note', 'Notes']
		] as const) as [key, label]}
			<button
				type="button"
				role="tab"
				aria-selected={filter === key}
				class="filter-pill"
				class:active={filter === key}
				onclick={() => (filter = key)}
			>
				{label}
				<span class="count">{counts[key]}</span>
			</button>
		{/each}
	</div>

	<div class="search-box">
		<Search size={15} />
		<input type="search" bind:value={search} placeholder="Search ideas, tags, places…" />
	</div>
</section>

{#if filteredEntries.length === 0}
	<div class="empty-state">
		{#if hearth.entries.length === 0}
			<div class="empty-badge"><Sparkles size={20} /></div>
			<h2>Your shared family board is ready</h2>
			<p>
				Start jotting down trip ideas, dinner plans, or date nights right here. Everything is
				cryptographically signed and merges cleanly via consensus whenever you scan your partner’s QR
				code.
			</p>
			<div class="empty-actions">
				<button type="button" class="btn-primary" onclick={() => openNew('idea')}>
					<Plus size={16} /> Write First Idea
				</button>
				<button type="button" class="btn-secondary" onclick={() => hearth.loadStarterExamples()}>
					<Sparkles size={15} /> Load Sample Family Week
				</button>
				<a href={resolve('/pair')} class="btn-ghost">
					<QrCode size={15} /> Pair Devices via QR
				</a>
				<a href={resolve('/guide')} class="btn-ghost">
					<BookOpen size={15} /> Browse mdsvex Templates
				</a>
			</div>
		{:else}
			<h3>No matching entries</h3>
			<p>Try clearing your search or switching category filters.</p>
		{/if}
	</div>
{:else}
	<div class="feed-list">
		{#each filteredEntries as entry (entry.id)}
			<FeedCard {entry} onEdit={openEdit} />
		{/each}
	</div>
{/if}

<EntryComposer bind:open={composerOpen} editing={editingEntry} {initialKind} />

<style>
	.hero {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.25rem;
		flex-wrap: wrap;
	}
	.hero-copy h1 {
		margin: 0 0 0.25rem;
		font-family: var(--font-serif);
		font-size: 1.95rem;
		letter-spacing: -0.02em;
	}
	.hero-copy p {
		margin: 0;
		color: var(--muted);
		font-size: 0.93rem;
		max-width: 560px;
		line-height: 1.5;
	}
	.new-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.65rem 1.1rem;
		border-radius: 12px;
		border: none;
		background: var(--accent);
		color: #fff;
		font-weight: 650;
		font-size: 0.9rem;
		cursor: pointer;
		box-shadow: 0 4px 14px rgba(196, 93, 58, 0.25);
		transition: transform 0.12s ease, background 0.15s ease;
	}
	.new-btn:hover {
		background: var(--accent-dark);
		transform: translateY(-1px);
	}
	.controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
		flex-wrap: wrap;
	}
	.filter-row {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
	}
	.filter-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.4rem 0.75rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--muted);
		font-size: 0.83rem;
		font-weight: 600;
		cursor: pointer;
	}
	.filter-pill.active {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--ink-inverse);
	}
	.filter-pill .count {
		font-size: 0.73rem;
		opacity: 0.75;
	}
	.search-box {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.42rem 0.75rem;
		border-radius: 11px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--muted);
		min-width: 220px;
	}
	.search-box input {
		border: none;
		outline: none;
		background: transparent;
		color: var(--ink);
		font-size: 0.86rem;
		width: 100%;
	}
	.feed-list {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.empty-state {
		background: var(--surface);
		border: 1px dashed var(--border-strong);
		border-radius: 20px;
		padding: 2.5rem 1.5rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.7rem;
	}
	.empty-badge {
		width: 46px;
		height: 46px;
		border-radius: 14px;
		background: var(--tint-plan-bg);
		color: var(--accent);
		display: grid;
		place-items: center;
	}
	.empty-state h2,
	.empty-state h3 {
		margin: 0;
		font-family: var(--font-serif);
	}
	.empty-state p {
		margin: 0;
		max-width: 480px;
		color: var(--muted);
		font-size: 0.92rem;
		line-height: 1.55;
	}
	.empty-actions {
		display: flex;
		gap: 0.6rem;
		flex-wrap: wrap;
		justify-content: center;
		margin-top: 0.4rem;
	}
	.btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.6rem 1.05rem;
		border-radius: 11px;
		border: none;
		background: var(--accent);
		color: #fff;
		font-weight: 600;
		font-size: 0.87rem;
		cursor: pointer;
	}
	.btn-secondary {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.6rem 1.05rem;
		border-radius: 11px;
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		font-weight: 600;
		font-size: 0.87rem;
		cursor: pointer;
	}
	.btn-ghost {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.6rem 0.95rem;
		border-radius: 11px;
		border: 1px solid var(--border);
		background: transparent;
		color: var(--muted);
		font-weight: 600;
		font-size: 0.86rem;
	}
	.btn-ghost:hover {
		color: var(--ink);
		background: var(--surface-alt);
	}
</style>
