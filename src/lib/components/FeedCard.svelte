<script lang="ts">
	import type { EntryStatus, FeedEntry } from '#lib/consensus/types';
	import { hearth } from '#lib/stores/hearth.svelte';
	import RichMarkdown from './RichMarkdown.svelte';
	import {
		Heart,
		MessageCircle,
		Pin,
		Pencil,
		Trash2,
		Calendar,
		Clock,
		MapPin,
		CheckCircle2,
		Circle,
		Plus,
		ShieldCheck,
		Sparkles,
		Send
	} from '@lucide/svelte';

	let {
		entry,
		onEdit
	}: {
		entry: FeedEntry;
		onEdit: (entry: FeedEntry) => void;
	} = $props();

	let showComments = $state(false);
	let commentDraft = $state('');
	let newTask = $state('');
	let showAddTask = $state(false);

	let myNodeId = $derived(hearth.identity?.nodeId ?? '');
	let hasVoted = $derived(entry.votes.includes(myNodeId));
	let doneCount = $derived(entry.checklist.filter((c) => c.done).length);

	const STATUS_ORDER: EntryStatus[] = ['spark', 'considering', 'planned', 'done'];
	const STATUS_LABELS: Record<EntryStatus, string> = {
		spark: 'Spark',
		considering: 'Considering',
		planned: 'Planned',
		done: 'Done'
	};

	function formatDateRange(date: string | null, endDate: string | null): string {
		if (!date) return '';
		const fmt = (iso: string) => {
			const [y, m, d] = iso.split('-').map(Number);
			return new Date(y, m - 1, d).toLocaleDateString(undefined, {
				month: 'short',
				day: 'numeric'
			});
		};
		return endDate && endDate !== date ? `${fmt(date)} – ${fmt(endDate)}` : fmt(date);
	}

	function formatTimeAgo(ms: number): string {
		const diff = Math.max(0, Date.now() - ms);
		const mins = Math.floor(diff / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m ago`;
		const hrs = Math.floor(mins / 60);
		if (hrs < 24) return `${hrs}h ago`;
		const days = Math.floor(hrs / 24);
		return `${days}d ago`;
	}

	async function cycleStatus() {
		const idx = STATUS_ORDER.indexOf(entry.status);
		const next = STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
		await hearth.updateEntry(entry.id, { status: next });
	}

	async function handleAddTask(e: Event) {
		e.preventDefault();
		if (!newTask.trim()) return;
		await hearth.addChecklistItem(entry.id, newTask);
		newTask = '';
	}

	async function handleAddComment(e: Event) {
		e.preventDefault();
		if (!commentDraft.trim()) return;
		await hearth.addComment(entry.id, commentDraft);
		commentDraft = '';
	}
</script>

<article class="card accent-{entry.color}">
	<div class="card-top">
		<div class="badges">
			<span class="kind-badge kind-{entry.kind}">{entry.kind}</span>
			<button
				type="button"
				class="status-badge status-{entry.status}"
				onclick={cycleStatus}
				title="Click to cycle status"
			>
				{STATUS_LABELS[entry.status]}
			</button>
			{#if entry.pinned}
				<span class="pin-badge" title="Pinned"><Pin size={12} /> Pinned</span>
			{/if}
		</div>

		<div class="top-right">
			<span
				class="consensus-pill"
				class:agreed={entry.consensusState === 'consensus'}
				title={entry.consensusState === 'consensus'
					? 'Agreed by multi-peer cryptographic consensus'
					: 'Saved locally — will reach consensus on next WebRTC sync'}
			>
				{#if entry.consensusState === 'consensus'}
					<ShieldCheck size={13} /> Consensus
				{:else}
					<Sparkles size={12} /> Local
				{/if}
			</span>
		</div>
	</div>

	<h3 class="card-title">{entry.title}</h3>

	<div class="meta-line">
		<span class="author">{entry.authorName}</span>
		<span class="dot">·</span>
		<span>{formatTimeAgo(entry.updatedAt.wallMs)}</span>
		{#if entry.date}
			<span class="meta-chip">
				<Calendar size={13} /> {formatDateRange(entry.date, entry.endDate)}
			</span>
		{/if}
		{#if entry.time}
			<span class="meta-chip">
				<Clock size={13} /> {entry.time}
			</span>
		{/if}
		{#if entry.location}
			<span class="meta-chip">
				<MapPin size={13} /> {entry.location}
			</span>
		{/if}
	</div>

	{#if entry.body.trim()}
		<div class="card-body">
			<RichMarkdown source={entry.body} />
		</div>
	{/if}

	{#if entry.checklist.length > 0 || showAddTask}
		<div class="checklist-box">
			<div class="checklist-header">
				<span>Checklist</span>
				{#if entry.checklist.length > 0}
					<span class="check-count">{doneCount}/{entry.checklist.length} done</span>
				{/if}
			</div>
			<ul class="checklist">
				{#each entry.checklist as item (item.id)}
					<li class:done={item.done}>
						<button
							type="button"
							class="check-toggle"
							onclick={() => hearth.toggleChecklistItem(entry.id, item.id, !item.done)}
							aria-label={item.done ? 'Mark incomplete' : 'Mark complete'}
						>
							{#if item.done}
								<CheckCircle2 size={17} />
							{:else}
								<Circle size={17} />
							{/if}
							<span>{item.text}</span>
						</button>
						<button
							type="button"
							class="check-rm"
							onclick={() => hearth.removeChecklistItem(entry.id, item.id)}
							aria-label="Remove item"
						>
							<Trash2 size={13} />
						</button>
					</li>
				{/each}
			</ul>
			{#if showAddTask}
				<form class="inline-task-form" onsubmit={handleAddTask}>
					<input type="text" bind:value={newTask} placeholder="New checklist item…" />
					<button type="submit">Add</button>
				</form>
			{/if}
		</div>
	{/if}

	{#if entry.tags.length > 0}
		<div class="tags">
			{#each entry.tags as tag}
				<span class="tag">#{tag}</span>
			{/each}
		</div>
	{/if}

	<footer class="card-footer">
		<div class="footer-left">
			<button
				type="button"
				class="action-btn"
				class:voted={hasVoted}
				onclick={() => hearth.toggleVote(entry.id)}
			>
				<Heart size={15} fill={hasVoted ? 'currentColor' : 'none'} />
				<span>{entry.votes.length || 'Love'}</span>
			</button>

			<button
				type="button"
				class="action-btn"
				onclick={() => (showComments = !showComments)}
			>
				<MessageCircle size={15} />
				<span>{entry.comments.length || 'Note'}</span>
			</button>

			<button
				type="button"
				class="action-btn"
				onclick={() => (showAddTask = !showAddTask)}
				title="Add checklist item"
			>
				<Plus size={15} />
				<span>Task</span>
			</button>
		</div>

		<div class="footer-right">
			<button
				type="button"
				class="icon-btn"
				class:active={entry.pinned}
				onclick={() => hearth.updateEntry(entry.id, { pinned: !entry.pinned })}
				title={entry.pinned ? 'Unpin' : 'Pin to top'}
			>
				<Pin size={15} />
			</button>
			<button type="button" class="icon-btn" onclick={() => onEdit(entry)} title="Edit">
				<Pencil size={15} />
			</button>
			<button
				type="button"
				class="icon-btn danger"
				onclick={() => hearth.deleteEntry(entry.id)}
				title="Delete"
			>
				<Trash2 size={15} />
			</button>
		</div>
	</footer>

	{#if showComments}
		<div class="comments-panel">
			{#if entry.comments.length > 0}
				<ul class="comment-list">
					{#each entry.comments as c (c.id)}
						<li>
							<div class="comment-head">
								<strong>{c.authorName}</strong>
								<span>{formatTimeAgo(c.createdAt.wallMs)}</span>
							</div>
							<p>{c.body}</p>
						</li>
					{/each}
				</ul>
			{/if}
			<form class="comment-form" onsubmit={handleAddComment}>
				<input type="text" bind:value={commentDraft} placeholder="Leave a quick thought…" />
				<button type="submit" disabled={!commentDraft.trim()} aria-label="Send comment">
					<Send size={14} />
				</button>
			</form>
		</div>
	{/if}
</article>

<style>
	.card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-left: 4px solid var(--card-accent, var(--accent));
		border-radius: 16px;
		padding: 1.15rem 1.25rem;
		box-shadow: var(--shadow-xs);
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.accent-terracotta {
		--card-accent: var(--accent);
	}
	.accent-sage {
		--card-accent: var(--sage);
	}
	.accent-ochre {
		--card-accent: var(--ochre);
	}
	.accent-plum {
		--card-accent: var(--plum);
	}
	.accent-slate {
		--card-accent: var(--slate);
	}
	.card-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.badges {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.kind-badge {
		font-size: 0.7rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		padding: 0.16rem 0.55rem;
		border-radius: 999px;
	}
	.kind-idea {
		background: var(--tint-idea-bg);
		color: var(--tint-idea-fg);
	}
	.kind-plan {
		background: var(--tint-plan-bg);
		color: var(--tint-plan-fg);
	}
	.kind-event {
		background: var(--tint-event-bg);
		color: var(--tint-event-fg);
	}
	.kind-note {
		background: var(--tint-note-bg);
		color: var(--tint-note-fg);
	}
	.status-badge {
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		font-size: 0.73rem;
		font-weight: 600;
		padding: 0.14rem 0.55rem;
		border-radius: 999px;
		cursor: pointer;
	}
	.status-done {
		background: var(--tint-ok-bg);
		border-color: var(--tint-ok-border);
		color: var(--tint-ok-fg);
	}
	.pin-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.72rem;
		color: var(--accent);
		font-weight: 600;
	}
	.consensus-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.72rem;
		font-weight: 600;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
		background: var(--tint-warn-bg);
		color: var(--tint-warn-fg);
	}
	.consensus-pill.agreed {
		background: var(--tint-ok-bg);
		color: var(--tint-ok-fg);
	}
	.card-title {
		margin: 0;
		font-family: var(--font-serif);
		font-size: 1.24rem;
		line-height: 1.3;
		color: var(--ink);
	}
	.meta-line {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: wrap;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.author {
		font-weight: 650;
		color: var(--ink);
	}
	.meta-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		background: var(--surface-alt);
		padding: 0.15rem 0.5rem;
		border-radius: 7px;
		color: var(--ink);
		font-weight: 500;
	}
	.card-body {
		padding-top: 0.15rem;
	}
	.checklist-box {
		background: var(--surface-alt);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 0.75rem 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.checklist-header {
		display: flex;
		justify-content: space-between;
		font-size: 0.75rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
	}
	.checklist {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.checklist li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
	}
	.check-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		background: none;
		border: none;
		padding: 0.15rem 0;
		color: var(--ink);
		font-size: 0.9rem;
		text-align: left;
		cursor: pointer;
		flex: 1;
	}
	.checklist li.done .check-toggle {
		color: var(--muted);
		text-decoration: line-through;
	}
	.check-rm {
		background: none;
		border: none;
		color: var(--muted);
		opacity: 0.6;
		cursor: pointer;
		padding: 0.2rem;
	}
	.check-rm:hover {
		opacity: 1;
		color: var(--danger);
	}
	.inline-task-form {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.2rem;
	}
	.inline-task-form input {
		flex: 1;
		padding: 0.4rem 0.65rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--input-bg);
		color: var(--ink);
		font-size: 0.85rem;
	}
	.inline-task-form button {
		padding: 0.4rem 0.75rem;
		border-radius: 8px;
		border: none;
		background: var(--ink);
		color: var(--ink-inverse);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}
	.tags {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
	}
	.tag {
		font-size: 0.76rem;
		color: var(--muted);
		background: var(--surface-alt);
		padding: 0.12rem 0.5rem;
		border-radius: 6px;
	}
	.card-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-top: 0.55rem;
		border-top: 1px solid var(--border);
	}
	.footer-left,
	.footer-right {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.action-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.34rem 0.65rem;
		border-radius: 9px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--muted);
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
	}
	.action-btn:hover {
		background: var(--surface-alt);
		color: var(--ink);
	}
	.action-btn.voted {
		color: var(--accent);
		background: var(--tint-plan-bg);
	}
	.icon-btn {
		background: none;
		border: none;
		color: var(--muted);
		padding: 0.36rem;
		border-radius: 8px;
		cursor: pointer;
	}
	.icon-btn:hover {
		background: var(--surface-alt);
		color: var(--ink);
	}
	.icon-btn.active {
		color: var(--accent);
	}
	.icon-btn.danger:hover {
		color: var(--danger);
	}
	.comments-panel {
		border-top: 1px solid var(--border);
		padding-top: 0.7rem;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	.comment-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.comment-list li {
		background: var(--surface-alt);
		border-radius: 10px;
		padding: 0.55rem 0.75rem;
	}
	.comment-head {
		display: flex;
		justify-content: space-between;
		font-size: 0.76rem;
		color: var(--muted);
		margin-bottom: 0.2rem;
	}
	.comment-head strong {
		color: var(--ink);
	}
	.comment-list p {
		margin: 0;
		font-size: 0.87rem;
		color: var(--ink);
	}
	.comment-form {
		display: flex;
		gap: 0.4rem;
	}
	.comment-form input {
		flex: 1;
		padding: 0.45rem 0.7rem;
		border-radius: 9px;
		border: 1px solid var(--border-strong);
		background: var(--input-bg);
		color: var(--ink);
		font-size: 0.86rem;
	}
	.comment-form button {
		display: grid;
		place-items: center;
		padding: 0 0.75rem;
		border-radius: 9px;
		border: none;
		background: var(--accent);
		color: #fff;
		cursor: pointer;
	}
	.comment-form button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
</style>
