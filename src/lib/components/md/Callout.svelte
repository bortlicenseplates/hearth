<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		kind = 'note',
		label,
		children
	}: {
		kind?: 'note' | 'tip' | 'budget' | 'packing';
		label?: Snippet;
		children?: Snippet;
	} = $props();

	const titles: Record<string, string> = {
		note: 'Note',
		tip: 'Tip',
		budget: 'Budget',
		packing: 'Packing List'
	};
</script>

<aside class="md-callout md-callout-{kind}">
	<div class="md-callout-title">
		{#if label}
			{@render label()}
		{:else}
			{titles[kind] ?? 'Note'}
		{/if}
	</div>
	{#if children}
		<div class="md-callout-body">
			{@render children()}
		</div>
	{/if}
</aside>

<style>
	.md-callout {
		margin: 0.75rem 0;
		padding: 0.75rem 0.95rem;
		border-radius: 10px;
		border-left: 3.5px solid var(--callout-border);
		background: var(--callout-bg);
		font-size: 0.92rem;
	}
	.md-callout-note {
		--callout-border: var(--callout-note-border);
		--callout-bg: var(--callout-note-bg);
	}
	.md-callout-tip {
		--callout-border: var(--callout-tip-border);
		--callout-bg: var(--callout-tip-bg);
	}
	.md-callout-budget {
		--callout-border: var(--callout-budget-border);
		--callout-bg: var(--callout-budget-bg);
	}
	.md-callout-packing {
		--callout-border: var(--callout-packing-border);
		--callout-bg: var(--callout-packing-bg);
	}
	.md-callout-title {
		font-weight: 650;
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--callout-border);
		margin-bottom: 0.3rem;
	}
	.md-callout-body :global(p:first-child) {
		margin-top: 0;
	}
	.md-callout-body :global(p:last-child),
	.md-callout-body :global(ul:last-child) {
		margin-bottom: 0;
	}
</style>
