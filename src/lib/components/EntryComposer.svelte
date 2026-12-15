<script lang="ts">
	import type { EntryColor, EntryKind, EntryStatus, FeedEntry } from '#lib/consensus/types';
	import { hearth } from '#lib/stores/hearth.svelte';
	import RichMarkdown from './RichMarkdown.svelte';
	import {
		X,
		Lightbulb,
		ClipboardList,
		Calendar,
		StickyNote,
		Plus,
		Trash2,
		Eye,
		Pencil
	} from '@lucide/svelte';

	let {
		open = $bindable(false),
		editing = null,
		initialKind = 'idea',
		initialDate = null
	}: {
		open: boolean;
		editing?: FeedEntry | null;
		initialKind?: EntryKind;
		initialDate?: string | null;
	} = $props();

	let kind = $state<EntryKind>('idea');
	let title = $state('');
	let body = $state('');
	let status = $state<EntryStatus>('spark');
	let tagsInput = $state('');
	let date = $state('');
	let endDate = $state('');
	let time = $state('');
	let location = $state('');
	let color = $state<EntryColor>('sage');
	let checklistDraft = $state<string[]>([]);
	let newCheckItem = $state('');
	let tab = $state<'write' | 'preview'>('write');
	let saving = $state(false);

	$effect(() => {
		if (!open) return;
		if (editing) {
			kind = editing.kind;
			title = editing.title;
			body = editing.body;
			status = editing.status;
			tagsInput = editing.tags.join(', ');
			date = editing.date ?? '';
			endDate = editing.endDate ?? '';
			time = editing.time ?? '';
			location = editing.location ?? '';
			color = editing.color;
			checklistDraft = [];
		} else {
			kind = initialKind;
			title = '';
			body = '';
			status = initialKind === 'idea' ? 'spark' : 'planned';
			tagsInput = '';
			date = initialDate ?? '';
			endDate = '';
			time = '';
			location = '';
			color =
				initialKind === 'idea'
					? 'sage'
					: initialKind === 'plan'
						? 'terracotta'
						: initialKind === 'event'
							? 'plum'
							: 'ochre';
			checklistDraft = [];
		}
		newCheckItem = '';
		tab = 'write';
	});

	function selectKind(k: EntryKind) {
		kind = k;
		if (!editing) {
			status = k === 'idea' ? 'spark' : 'planned';
			color =
				k === 'idea' ? 'sage' : k === 'plan' ? 'terracotta' : k === 'event' ? 'plum' : 'ochre';
		}
	}

	function insertDirective(name: string, label: string, sample: string) {
		const snippet = `\n:::${name}[${label}]\n${sample}\n:::\n`;
		body = body ? body.trimEnd() + '\n' + snippet : snippet.trimStart();
		tab = 'write';
	}

	function addDraftCheckItem() {
		const trimmed = newCheckItem.trim();
		if (!trimmed) return;
		checklistDraft = [...checklistDraft, trimmed];
		newCheckItem = '';
	}

	async function handleSubmit(e: Event) {
		e.preventDefault();
		if (!title.trim() || saving) return;
		saving = true;
		try {
			const tags = tagsInput
				.split(',')
				.map((t) => t.trim().toLowerCase())
				.filter(Boolean);

			if (editing) {
				await hearth.updateEntry(editing.id, {
					kind,
					title: title.trim(),
					body,
					status,
					tags,
					date: date || null,
					endDate: endDate || null,
					time: time || null,
					location: location.trim() || null,
					color
				});
			} else {
				await hearth.createEntry({
					kind,
					title: title.trim(),
					body,
					status,
					tags,
					date: date || null,
					endDate: endDate || null,
					time: time || null,
					location: location.trim() || null,
					color,
					checklist: checklistDraft
				});
			}
			open = false;
		} finally {
			saving = false;
		}
	}
</script>

{#if open}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) open = false;
		}}
	>
		<div class="modal-sheet" role="dialog" aria-modal="true" aria-label={editing ? 'Edit entry' : 'New entry'}>
			<header class="modal-header">
				<h2>{editing ? 'Edit Entry' : 'Share Something New'}</h2>
				<button type="button" class="icon-close" onclick={() => (open = false)} aria-label="Close">
					<X size={20} />
				</button>
			</header>

			<form class="composer-form" onsubmit={handleSubmit}>
				<div class="kind-row" role="radiogroup" aria-label="Entry type">
					<button
						type="button"
						class="kind-pill"
						class:active={kind === 'idea'}
						onclick={() => selectKind('idea')}
					>
						<Lightbulb size={15} /> Idea
					</button>
					<button
						type="button"
						class="kind-pill"
						class:active={kind === 'plan'}
						onclick={() => selectKind('plan')}
					>
						<ClipboardList size={15} /> Plan
					</button>
					<button
						type="button"
						class="kind-pill"
						class:active={kind === 'event'}
						onclick={() => selectKind('event')}
					>
						<Calendar size={15} /> Event
					</button>
					<button
						type="button"
						class="kind-pill"
						class:active={kind === 'note'}
						onclick={() => selectKind('note')}
					>
						<StickyNote size={15} /> Note
					</button>
				</div>

				<label class="field">
					<span>Title</span>
					<input
						type="text"
						bind:value={title}
						placeholder={kind === 'idea'
							? 'e.g. Weekend cabin trip in October'
							: kind === 'event'
								? 'e.g. Pediatrician checkup or Date night'
								: 'Give it a clear, warm title…'}
						required
					/>
				</label>

				<div class="editor-block">
					<div class="editor-toolbar">
						<div class="editor-tabs">
							<button
								type="button"
								class="etab"
								class:active={tab === 'write'}
								onclick={() => (tab = 'write')}
							>
								<Pencil size={13} /> Write (mdsvex)
							</button>
							<button
								type="button"
								class="etab"
								class:active={tab === 'preview'}
								onclick={() => (tab = 'preview')}
							>
								<Eye size={13} /> Preview
							</button>
						</div>
						<div class="directive-chips">
							<button
								type="button"
								class="chip-btn"
								onclick={() => insertDirective('tip', 'Tip', 'Helpful detail or booking note')}
							>
								+ Tip
							</button>
							<button
								type="button"
								class="chip-btn"
								onclick={() => insertDirective('budget', 'Budget', '- Item: **$50**')}
							>
								+ Budget
							</button>
							<button
								type="button"
								class="chip-btn"
								onclick={() => insertDirective('packing', 'Packing', 'Jackets, snacks, chargers')}
							>
								+ Packing
							</button>
						</div>
					</div>

					{#if tab === 'write'}
						<textarea
							bind:value={body}
							rows="6"
							placeholder="Write in Markdown or mdsvex directives (:::tip, :::budget, :::packing, :::note)…"
						></textarea>
					{:else}
						<div class="preview-pane">
							{#if body.trim()}
								<RichMarkdown source={body} />
							{:else}
								<p class="empty-preview">Nothing to preview yet.</p>
							{/if}
						</div>
					{/if}
				</div>

				<div class="grid-two">
					<label class="field">
						<span>Date (shows on Calendar)</span>
						<input type="date" bind:value={date} />
					</label>
					<label class="field">
						<span>Time (optional)</span>
						<input type="time" bind:value={time} />
					</label>
				</div>

				<div class="grid-two">
					<label class="field">
						<span>End Date (multi-day)</span>
						<input type="date" bind:value={endDate} />
					</label>
					<label class="field">
						<span>Location (optional)</span>
						<input type="text" bind:value={location} placeholder="e.g. Osteria Bella" />
					</label>
				</div>

				<div class="grid-two">
					<label class="field">
						<span>Status</span>
						<select bind:value={status}>
							<option value="spark">Spark</option>
							<option value="considering">Considering</option>
							<option value="planned">Planned</option>
							<option value="done">Done</option>
						</select>
					</label>
					<label class="field">
						<span>Tags (comma separated)</span>
						<input type="text" bind:value={tagsInput} placeholder="travel, weekend, home" />
					</label>
				</div>

				{#if !editing}
					<div class="checklist-builder">
						<span class="field-label">Checklist Items (optional)</span>
						<div class="check-input-row">
							<input
								type="text"
								bind:value={newCheckItem}
								placeholder="Add a step or packing item…"
								onkeydown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										addDraftCheckItem();
									}
								}}
							/>
							<button type="button" class="add-check-btn" onclick={addDraftCheckItem}>
								<Plus size={16} /> Add
							</button>
						</div>
						{#if checklistDraft.length > 0}
							<ul class="draft-list">
								{#each checklistDraft as item, idx}
									<li>
										<span>{item}</span>
										<button
											type="button"
											class="rm-btn"
											onclick={() =>
												(checklistDraft = checklistDraft.filter((_, i) => i !== idx))}
											aria-label="Remove item"
										>
											<Trash2 size={14} />
										</button>
									</li>
								{/each}
							</ul>
						{/if}
					</div>
				{/if}

				<div class="color-row">
					<span class="field-label">Card Accent</span>
					<div class="swatches">
						{#each (['terracotta', 'sage', 'ochre', 'plum', 'slate'] as const) as swatch}
							<button
								type="button"
								class="swatch swatch-{swatch}"
								class:selected={color === swatch}
								onclick={() => (color = swatch)}
								aria-label={swatch}
							></button>
						{/each}
					</div>
				</div>

				<footer class="modal-footer">
					<button type="button" class="btn-secondary" onclick={() => (open = false)}>
						Cancel
					</button>
					<button type="submit" class="btn-primary" disabled={!title.trim() || saving}>
						{saving ? 'Saving…' : editing ? 'Save Changes' : 'Add to Shared Feed'}
					</button>
				</footer>
			</form>
		</div>
	</div>
{/if}

<style>
	.modal-backdrop {
		position: fixed;
		inset: 0;
		background: var(--backdrop-bg);
		backdrop-filter: blur(4px);
		display: grid;
		place-items: center;
		padding: 1rem;
		z-index: 60;
	}
	.modal-sheet {
		width: min(640px, 100%);
		max-height: 92vh;
		overflow-y: auto;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 20px;
		box-shadow: 0 24px 60px rgba(24, 19, 15, 0.22);
		padding: 1.35rem;
	}
	.modal-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1rem;
	}
	.modal-header h2 {
		margin: 0;
		font-family: var(--font-serif);
		font-size: 1.35rem;
		color: var(--ink);
	}
	.icon-close {
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
		padding: 0.35rem;
		border-radius: 8px;
	}
	.icon-close:hover {
		background: var(--surface-alt);
		color: var(--ink);
	}
	.composer-form {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.kind-row {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 0.45rem;
	}
	@media (max-width: 480px) {
		.kind-row {
			grid-template-columns: repeat(2, 1fr);
		}
	}
	.kind-pill {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		padding: 0.5rem 0.65rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-alt);
		color: var(--muted);
		font-weight: 600;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.kind-pill.active {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--ink-inverse);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.field span,
	.field-label {
		font-size: 0.78rem;
		font-weight: 650;
		color: var(--muted);
		letter-spacing: 0.01em;
	}
	.field input,
	.field select,
	.editor-block textarea,
	.check-input-row input {
		width: 100%;
		padding: 0.58rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--input-bg);
		color: var(--ink);
		font-family: inherit;
		font-size: 0.92rem;
		box-sizing: border-box;
	}
	.field input:focus,
	.field select:focus,
	.editor-block textarea:focus,
	.check-input-row input:focus {
		outline: 2px solid rgba(196, 93, 58, 0.28);
		border-color: var(--accent);
	}
	.editor-block {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.editor-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.editor-tabs {
		display: inline-flex;
		background: var(--surface-alt);
		padding: 2px;
		border-radius: 9px;
		border: 1px solid var(--border);
	}
	.etab {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.32rem 0.65rem;
		border: none;
		background: transparent;
		color: var(--muted);
		font-size: 0.78rem;
		font-weight: 600;
		border-radius: 7px;
		cursor: pointer;
	}
	.etab.active {
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
	}
	.directive-chips {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
	}
	.chip-btn {
		padding: 0.25rem 0.55rem;
		font-size: 0.74rem;
		font-weight: 600;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		cursor: pointer;
	}
	.chip-btn:hover {
		background: var(--surface-hover);
	}
	.editor-block textarea {
		font-family: var(--font-mono);
		font-size: 0.84rem;
		line-height: 1.5;
		resize: vertical;
	}
	.preview-pane {
		min-height: 120px;
		padding: 0.85rem 1rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--input-bg);
	}
	.empty-preview {
		color: var(--muted);
		font-style: italic;
		margin: 0;
		font-size: 0.88rem;
	}
	.grid-two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	@media (max-width: 520px) {
		.grid-two {
			grid-template-columns: 1fr;
		}
	}
	.checklist-builder {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.check-input-row {
		display: flex;
		gap: 0.45rem;
	}
	.add-check-btn {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0 0.85rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		font-weight: 600;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.draft-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.draft-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.4rem 0.65rem;
		background: var(--surface-alt);
		border-radius: 8px;
		font-size: 0.86rem;
	}
	.rm-btn {
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
	}
	.rm-btn:hover {
		color: var(--danger);
	}
	.color-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.swatches {
		display: flex;
		gap: 0.5rem;
	}
	.swatch {
		width: 24px;
		height: 24px;
		border-radius: 999px;
		border: 2px solid transparent;
		cursor: pointer;
	}
	.swatch.selected {
		border-color: var(--ink);
		transform: scale(1.12);
	}
	.swatch-terracotta {
		background: #c45d3a;
	}
	.swatch-sage {
		background: #3f7352;
	}
	.swatch-ochre {
		background: #b87d28;
	}
	.swatch-plum {
		background: #7d4e6d;
	}
	.swatch-slate {
		background: #4b6584;
	}
	.modal-footer {
		display: flex;
		justify-content: flex-end;
		gap: 0.6rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--border);
	}
	.btn-secondary {
		padding: 0.55rem 1rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: transparent;
		color: var(--ink);
		font-weight: 600;
		cursor: pointer;
	}
	.btn-primary {
		padding: 0.55rem 1.15rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: #fff;
		font-weight: 600;
		cursor: pointer;
	}
	.btn-primary:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
