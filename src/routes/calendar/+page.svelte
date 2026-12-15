<script lang="ts">
	import EntryComposer from '#lib/components/EntryComposer.svelte';
	import FeedCard from '#lib/components/FeedCard.svelte';
	import type { FeedEntry } from '#lib/consensus/types';
	import { hearth } from '#lib/stores/hearth.svelte';
	import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon } from '@lucide/svelte';

	const today = new Date();
	const todayIso = toIsoDate(today);

	let viewYear = $state(today.getFullYear());
	let viewMonth = $state(today.getMonth()); // 0-indexed
	let selectedIso = $state<string>(todayIso);
	let composerOpen = $state(false);
	let editingEntry = $state<FeedEntry | null>(null);

	function toIsoDate(d: Date): string {
		const y = d.getFullYear();
		const m = String(d.getMonth() + 1).padStart(2, '0');
		const day = String(d.getDate()).padStart(2, '0');
		return `${y}-${m}-${day}`;
	}

	function entryCoversDate(entry: FeedEntry, iso: string): boolean {
		if (!entry.date) return false;
		if (!entry.endDate || entry.endDate < entry.date) {
			return entry.date === iso;
		}
		return iso >= entry.date && iso <= entry.endDate;
	}

	let monthLabel = $derived(
		new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
			month: 'long',
			year: 'numeric'
		})
	);

	interface CalendarCell {
		iso: string;
		day: number;
		inMonth: boolean;
		entries: FeedEntry[];
	}

	let calendarCells = $derived.by<CalendarCell[]>(() => {
		const firstOfMonth = new Date(viewYear, viewMonth, 1);
		const startWeekday = firstOfMonth.getDay(); // 0 = Sun
		const gridStart = new Date(viewYear, viewMonth, 1 - startWeekday);

		const dated = hearth.entries.filter((e) => e.date !== null);
		const cells: CalendarCell[] = [];
		for (let i = 0; i < 42; i++) {
			const d = new Date(gridStart);
			d.setDate(gridStart.getDate() + i);
			const iso = toIsoDate(d);
			cells.push({
				iso,
				day: d.getDate(),
				inMonth: d.getMonth() === viewMonth,
				entries: dated.filter((e) => entryCoversDate(e, iso))
			});
		}
		return cells;
	});

	let selectedDayEntries = $derived(
		hearth.entries
			.filter((e) => entryCoversDate(e, selectedIso))
			.sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'))
	);

	let upcomingEntries = $derived(
		hearth.entries
			.filter((e) => e.date !== null && (e.endDate ?? e.date) >= todayIso)
			.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
			.slice(0, 8)
	);

	function prevMonth() {
		if (viewMonth === 0) {
			viewMonth = 11;
			viewYear--;
		} else {
			viewMonth--;
		}
	}

	function nextMonth() {
		if (viewMonth === 11) {
			viewMonth = 0;
			viewYear++;
		} else {
			viewMonth++;
		}
	}

	function goToday() {
		viewYear = today.getFullYear();
		viewMonth = today.getMonth();
		selectedIso = todayIso;
	}

	function formatReadableDate(iso: string): string {
		const [y, m, d] = iso.split('-').map(Number);
		return new Date(y, m - 1, d).toLocaleDateString(undefined, {
			weekday: 'long',
			month: 'long',
			day: 'numeric'
		});
	}

	function openAddOnSelected() {
		editingEntry = null;
		composerOpen = true;
	}

	function openEdit(entry: FeedEntry) {
		editingEntry = entry;
		composerOpen = true;
	}
</script>

<section class="cal-head">
	<div>
		<h1>Shared Calendar</h1>
		<p>Every dated plan and event syncs automatically across your devices.</p>
	</div>
	<button type="button" class="add-btn" onclick={openAddOnSelected}>
		<Plus size={17} /> Add on {selectedIso.slice(5)}
	</button>
</section>

<div class="cal-layout">
	<div class="cal-card">
		<div class="month-bar">
			<h2>{monthLabel}</h2>
			<div class="month-nav">
				<button type="button" class="nav-btn" onclick={prevMonth} aria-label="Previous month">
					<ChevronLeft size={17} />
				</button>
				<button type="button" class="today-btn" onclick={goToday}>Today</button>
				<button type="button" class="nav-btn" onclick={nextMonth} aria-label="Next month">
					<ChevronRight size={17} />
				</button>
			</div>
		</div>

		<div class="weekdays">
			{#each ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as wd}
				<span>{wd}</span>
			{/each}
		</div>

		<div class="days-grid">
			{#each calendarCells as cell (cell.iso)}
				<button
					type="button"
					class="day-cell"
					class:outside={!cell.inMonth}
					class:today={cell.iso === todayIso}
					class:selected={cell.iso === selectedIso}
					onclick={() => (selectedIso = cell.iso)}
				>
					<span class="day-num">{cell.day}</span>
					{#if cell.entries.length > 0}
						<div class="dots">
							{#each cell.entries.slice(0, 3) as item}
								<span class="dot dot-{item.color}" title={item.title}></span>
							{/each}
						</div>
					{/if}
				</button>
			{/each}
		</div>
	</div>

	<aside class="upcoming-card">
		<h3><CalendarIcon size={16} /> Upcoming</h3>
		{#if upcomingEntries.length === 0}
			<p class="muted">No upcoming dated plans or events yet. Pick a day and add one!</p>
		{:else}
			<ul class="upcoming-list">
				{#each upcomingEntries as item (item.id)}
					<li>
						<button
							type="button"
							class="upcoming-item"
							onclick={() => {
								if (item.date) {
									selectedIso = item.date;
									const [y, m] = item.date.split('-').map(Number);
									viewYear = y;
									viewMonth = m - 1;
								}
							}}
						>
							<span class="u-bar dot-{item.color}"></span>
							<div class="u-copy">
								<strong>{item.title}</strong>
								<span>
									{item.date}{item.time ? ` · ${item.time}` : ''}{item.location
										? ` · ${item.location}`
										: ''}
								</span>
							</div>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</aside>
</div>

<section class="agenda">
	<div class="agenda-head">
		<h2>{formatReadableDate(selectedIso)}</h2>
		<button type="button" class="link-add" onclick={openAddOnSelected}>
			<Plus size={15} /> Schedule something for this day
		</button>
	</div>

	{#if selectedDayEntries.length === 0}
		<div class="empty-day">Nothing scheduled on this day yet.</div>
	{:else}
		<div class="day-entries">
			{#each selectedDayEntries as entry (entry.id)}
				<FeedCard {entry} onEdit={openEdit} />
			{/each}
		</div>
	{/if}
</section>

<EntryComposer
	bind:open={composerOpen}
	editing={editingEntry}
	initialKind="event"
	initialDate={selectedIso}
/>

<style>
	.cal-head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.25rem;
		flex-wrap: wrap;
	}
	.cal-head h1 {
		margin: 0 0 0.2rem;
		font-family: var(--font-serif);
		font-size: 1.9rem;
	}
	.cal-head p {
		margin: 0;
		color: var(--muted);
		font-size: 0.92rem;
	}
	.add-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.6rem 1rem;
		border-radius: 12px;
		border: none;
		background: var(--accent);
		color: #fff;
		font-weight: 650;
		font-size: 0.88rem;
		cursor: pointer;
	}
	.cal-layout {
		display: grid;
		grid-template-columns: 1.45fr 1fr;
		gap: 1.1rem;
		align-items: start;
	}
	@media (max-width: 780px) {
		.cal-layout {
			grid-template-columns: 1fr;
		}
	}
	.cal-card,
	.upcoming-card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 18px;
		padding: 1.15rem;
		box-shadow: var(--shadow-xs);
	}
	.month-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.9rem;
	}
	.month-bar h2 {
		margin: 0;
		font-family: var(--font-serif);
		font-size: 1.25rem;
	}
	.month-nav {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.nav-btn,
	.today-btn {
		border: 1px solid var(--border-strong);
		background: var(--surface-alt);
		color: var(--ink);
		border-radius: 9px;
		padding: 0.35rem 0.6rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
	}
	.weekdays {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		text-align: center;
		font-size: 0.72rem;
		font-weight: 700;
		text-transform: uppercase;
		color: var(--muted);
		margin-bottom: 0.4rem;
	}
	.days-grid {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 0.28rem;
	}
	.day-cell {
		aspect-ratio: 1 / 0.92;
		border: 1px solid transparent;
		background: transparent;
		border-radius: 11px;
		padding: 0.35rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: space-between;
		cursor: pointer;
		color: var(--ink);
	}
	.day-cell:hover {
		background: var(--surface-alt);
	}
	.day-cell.outside {
		color: var(--muted);
		opacity: 0.45;
	}
	.day-cell.today {
		border-color: var(--accent);
		font-weight: 700;
	}
	.day-cell.selected {
		background: var(--ink);
		color: var(--ink-inverse);
		opacity: 1;
	}
	.day-num {
		font-size: 0.85rem;
	}
	.dots {
		display: flex;
		gap: 3px;
	}
	.dot {
		width: 6px;
		height: 6px;
		border-radius: 999px;
	}
	.dot-terracotta {
		background: var(--accent);
	}
	.dot-sage {
		background: var(--sage);
	}
	.dot-ochre {
		background: var(--ochre);
	}
	.dot-plum {
		background: var(--plum);
	}
	.dot-slate {
		background: var(--slate);
	}
	.upcoming-card h3 {
		margin: 0 0 0.75rem;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-family: var(--font-serif);
		font-size: 1.1rem;
	}
	.muted {
		color: var(--muted);
		font-size: 0.88rem;
		margin: 0;
	}
	.upcoming-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.upcoming-item {
		width: 100%;
		display: flex;
		align-items: stretch;
		gap: 0.65rem;
		padding: 0.55rem 0.65rem;
		border-radius: 11px;
		border: 1px solid var(--border);
		background: var(--surface-alt);
		text-align: left;
		cursor: pointer;
	}
	.upcoming-item:hover {
		background: var(--surface-hover);
	}
	.u-bar {
		width: 4px;
		border-radius: 999px;
		flex-shrink: 0;
	}
	.u-copy {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
	}
	.u-copy strong {
		font-size: 0.88rem;
		color: var(--ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.u-copy span {
		font-size: 0.76rem;
		color: var(--muted);
	}
	.agenda {
		margin-top: 1.5rem;
	}
	.agenda-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 0.85rem;
		flex-wrap: wrap;
	}
	.agenda-head h2 {
		margin: 0;
		font-family: var(--font-serif);
		font-size: 1.35rem;
	}
	.link-add {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--ink);
		padding: 0.42rem 0.8rem;
		border-radius: 10px;
		font-size: 0.82rem;
		font-weight: 600;
		cursor: pointer;
	}
	.empty-day {
		background: var(--surface);
		border: 1px dashed var(--border-strong);
		border-radius: 14px;
		padding: 1.6rem;
		text-align: center;
		color: var(--muted);
		font-size: 0.9rem;
	}
	.day-entries {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
</style>
