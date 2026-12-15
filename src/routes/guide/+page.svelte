<script lang="ts">
	import GuideDoc, { metadata } from '../../content/guide.svx';
</script>

<article class="guide-shell">
	{#if metadata?.subtitle}
		<div class="guide-kicker">mdsvex 1.x Guide & Templates</div>
	{/if}
	<div class="guide-content">
		<GuideDoc />
	</div>
</article>

<style>
	.guide-shell {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 20px;
		padding: 1.75rem 1.85rem;
		box-shadow: var(--shadow-xs);
		max-width: 780px;
		margin: 0 auto;
	}
	@media (max-width: 560px) {
		.guide-shell {
			padding: 1.25rem;
		}
	}
	.guide-kicker {
		display: inline-block;
		font-size: 0.72rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent);
		background: var(--tint-plan-bg);
		padding: 0.2rem 0.6rem;
		border-radius: 999px;
		margin-bottom: 0.85rem;
	}
	.guide-content :global(h1) {
		margin-top: 0;
		font-family: var(--font-serif);
		font-size: 1.85rem;
	}
	.guide-content :global(h2) {
		font-family: var(--font-serif);
		font-size: 1.28rem;
		margin-top: 1.6rem;
		margin-bottom: 0.5rem;
	}
	.guide-content :global(p),
	.guide-content :global(li) {
		color: var(--ink);
		line-height: 1.65;
		font-size: 0.95rem;
	}
	.guide-content :global(code) {
		font-family: var(--font-mono);
		font-size: 0.84em;
		background: var(--surface-alt);
		padding: 0.12rem 0.35rem;
		border-radius: 5px;
		border: 1px solid var(--border);
	}
	.guide-content :global(pre) {
		background: var(--code-block-bg);
		color: var(--code-block-fg);
		padding: 0.95rem 1.1rem;
		border-radius: 12px;
		overflow-x: auto;
		font-size: 0.83rem;
	}
	.guide-content :global(pre code) {
		background: transparent;
		border: none;
		padding: 0;
		color: inherit;
	}
</style>
