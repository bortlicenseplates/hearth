<script lang="ts">
	import Markdown from 'mdsvex/Markdown.svelte';
	import Callout from './md/Callout.svelte';
	import TipDirective from './md/TipDirective.svelte';
	import BudgetDirective from './md/BudgetDirective.svelte';
	import PackingDirective from './md/PackingDirective.svelte';

	let {
		source,
		compact = false
	}: {
		source: string;
		compact?: boolean;
	} = $props();

	const directives = {
		note: Callout,
		tip: TipDirective,
		budget: BudgetDirective,
		packing: PackingDirective
	};
</script>

<div class="hearth-prose" class:compact>
	<Markdown {source} {directives} smart_punctuation={true} />
</div>

<style>
	.hearth-prose {
		color: var(--ink);
		line-height: 1.62;
		font-size: 0.95rem;
		word-wrap: break-word;
	}
	.hearth-prose.compact {
		font-size: 0.9rem;
		line-height: 1.55;
	}
	.hearth-prose :global(h1),
	.hearth-prose :global(h2),
	.hearth-prose :global(h3) {
		font-family: var(--font-serif);
		color: var(--ink);
		margin: 0.9rem 0 0.4rem;
		line-height: 1.25;
	}
	.hearth-prose :global(h1) {
		font-size: 1.35rem;
	}
	.hearth-prose :global(h2) {
		font-size: 1.15rem;
	}
	.hearth-prose :global(h3) {
		font-size: 1.02rem;
	}
	.hearth-prose :global(p) {
		margin: 0.5rem 0;
	}
	.hearth-prose :global(p:first-child),
	.hearth-prose :global(h1:first-child),
	.hearth-prose :global(h2:first-child),
	.hearth-prose :global(h3:first-child) {
		margin-top: 0;
	}
	.hearth-prose :global(p:last-child) {
		margin-bottom: 0;
	}
	.hearth-prose :global(ul),
	.hearth-prose :global(ol) {
		margin: 0.45rem 0;
		padding-left: 1.35rem;
	}
	.hearth-prose :global(li) {
		margin: 0.22rem 0;
	}
	.hearth-prose :global(blockquote) {
		margin: 0.65rem 0;
		padding: 0.25rem 0.9rem;
		border-left: 3px solid var(--border-strong);
		color: var(--muted);
		font-style: italic;
	}
	.hearth-prose :global(code) {
		font-family: var(--font-mono);
		font-size: 0.85em;
		background: var(--surface-alt);
		padding: 0.12rem 0.35rem;
		border-radius: 5px;
		border: 1px solid var(--border);
	}
	.hearth-prose :global(pre) {
		background: var(--code-block-bg);
		color: var(--code-block-fg);
		padding: 0.8rem 1rem;
		border-radius: 10px;
		overflow-x: auto;
		font-size: 0.83rem;
		margin: 0.7rem 0;
	}
	.hearth-prose :global(pre code) {
		background: transparent;
		border: none;
		padding: 0;
		color: inherit;
	}
	.hearth-prose :global(a) {
		color: var(--accent);
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.hearth-prose :global(hr) {
		border: none;
		border-top: 1px solid var(--border);
		margin: 0.9rem 0;
	}
</style>
