<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { EntryColor, EntryKind, EntryStatus } from '#lib/consensus/types';
	import { hearth } from '#lib/stores/hearth.svelte';
	import { Plus, Check } from '@lucide/svelte';

	let {
		title,
		kind = 'plan',
		summary,
		body,
		status = 'planned',
		tags = [],
		checklist = [],
		color = 'terracotta',
		offsetDays = null
	}: {
		title: string;
		kind?: EntryKind;
		summary: string;
		body: string;
		status?: EntryStatus;
		tags?: string[];
		checklist?: string[];
		color?: EntryColor;
		offsetDays?: number | null;
	} = $props();

	let added = $state(false);

	async function useTemplate() {
		let date: string | null = null;
		if (offsetDays !== null) {
			const d = new Date();
			d.setDate(d.getDate() + offsetDays);
			date = d.toISOString().slice(0, 10);
		}
		await hearth.createEntry({
			kind,
			title,
			body,
			status,
			tags,
			checklist,
			color,
			date
		});
		added = true;
		setTimeout(() => {
			void goto(resolve('/'));
		}, 550);
	}
</script>

<div class="tpl-card">
	<div class="tpl-meta">
		<span class="tpl-kind tpl-kind-{kind}">{kind}</span>
		<h4>{title}</h4>
		<p>{summary}</p>
	</div>
	<button class="tpl-btn" class:added onclick={useTemplate} disabled={added}>
		{#if added}
			<Check size={16} /> Added to Feed
		{:else}
			<Plus size={16} /> Use Template
		{/if}
	</button>
</div>

<style>
	.tpl-card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 1rem 1.15rem;
		margin: 0.8rem 0;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
		box-shadow: var(--shadow-xs);
	}
	@media (max-width: 600px) {
		.tpl-card {
			flex-direction: column;
			align-items: flex-start;
		}
	}
	.tpl-kind {
		display: inline-block;
		font-size: 0.7rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
		margin-bottom: 0.3rem;
	}
	.tpl-kind-plan {
		background: var(--tint-plan-bg);
		color: var(--tint-plan-fg);
	}
	.tpl-kind-idea {
		background: var(--tint-idea-bg);
		color: var(--tint-idea-fg);
	}
	.tpl-kind-event {
		background: var(--tint-event-bg);
		color: var(--tint-event-fg);
	}
	.tpl-kind-note {
		background: var(--tint-note-bg);
		color: var(--tint-note-fg);
	}
	.tpl-meta h4 {
		margin: 0 0 0.25rem;
		font-family: var(--font-serif);
		font-size: 1.05rem;
		color: var(--ink);
	}
	.tpl-meta p {
		margin: 0;
		color: var(--muted);
		font-size: 0.88rem;
	}
	.tpl-btn {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		padding: 0.5rem 0.9rem;
		border-radius: 10px;
		font-weight: 600;
		font-size: 0.85rem;
		cursor: pointer;
		transition: all 0.15s ease;
	}
	.tpl-btn:hover:not(:disabled) {
		background: var(--accent);
		border-color: var(--accent);
		color: #fff;
	}
	.tpl-btn.added {
		background: var(--sage);
		border-color: var(--sage);
		color: #fff;
	}
</style>
