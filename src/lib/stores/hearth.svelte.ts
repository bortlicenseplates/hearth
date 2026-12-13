import { generateIdentity } from '#lib/consensus/crypto';
import { ConsensusEngine } from '#lib/consensus/engine';
import { compareHlc } from '#lib/consensus/hlc';
import type {
	ConsensusStatusSnapshot,
	EntryColor,
	EntryKind,
	EntryStatus,
	FeedEntry,
	LocalIdentity,
	SignedOp,
	UpdatableEntryFields
} from '#lib/consensus/types';
import { WebRtcMesh, type ActivePeerInfo, type PendingAnswer, type PendingOffer } from '#lib/p2p/webrtc';
import { LocalPersistence } from '#lib/storage/db';

export interface SyncLogEntry {
	id: string;
	time: number;
	message: string;
}

class HearthStore {
	ready = $state(false);
	identity = $state<LocalIdentity | null>(null);
	entries = $state<FeedEntry[]>([]);
	allOps = $state<SignedOp[]>([]);
	consensus = $state<ConsensusStatusSnapshot>({
		stateRoot: '',
		heads: [],
		opCount: 0,
		uncommittedCount: 0,
		inConsensus: false,
		latestCheckpoint: null,
		knownPeers: []
	});
	activePeers = $state<ActivePeerInfo[]>([]);
	syncLogs = $state<SyncLogEntry[]>([]);
	offlineLanOnly = $state(false);

	private persistence = new LocalPersistence();
	private engine: ConsensusEngine | null = null;
	private mesh: WebRtcMesh | null = null;
	private initPromise: Promise<void> | null = null;

	get connectedCount(): number {
		return this.activePeers.filter((p) => p.state === 'connected').length;
	}

	init(): Promise<void> {
		if (this.initPromise) return this.initPromise;
		this.initPromise = this._init();
		return this.initPromise;
	}

	private async _init(): Promise<void> {
		let id = await this.persistence.loadIdentity();
		if (!id) {
			id = await generateIdentity('Me');
			await this.persistence.saveIdentity(id);
		}

		const ops = await this.persistence.loadAllOps();
		const checkpoint = await this.persistence.loadLatestCheckpoint();

		const engine = new ConsensusEngine(id);
		await engine.init(ops, checkpoint);

		this.engine = engine;
		this.identity = id;

		this.mesh = new WebRtcMesh(engine, {
			onPeersChange: (peers) => {
				this.activePeers = peers;
			},
			onOpsAccepted: async (acceptedOps) => {
				await this.persistence.saveOps(acceptedOps);
				this.refreshReactiveState();
			},
			onCheckpointCommitted: async (cp) => {
				await this.persistence.saveCheckpoint(cp);
				this.refreshReactiveState();
			},
			onLog: (message) => {
				this.pushLog(message);
			}
		});

		this.refreshReactiveState();
		this.ready = true;
	}

	private pushLog(message: string): void {
		const entry: SyncLogEntry = {
			id: crypto.randomUUID(),
			time: Date.now(),
			message
		};
		this.syncLogs = [entry, ...this.syncLogs].slice(0, 40);
	}

	private refreshReactiveState(): void {
		if (!this.engine) return;
		const state = this.engine.getState();
		this.entries = Object.values(state.entries)
			.filter((e) => !e.deleted)
			.sort((a, b) => {
				if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
				return compareHlc(b.updatedAt, a.updatedAt);
			});
		this.allOps = this.engine.getAllOps();
		this.consensus = this.engine.getStatus();
	}

	private async commitLocalOp(op: SignedOp): Promise<void> {
		await this.persistence.saveOps([op]);
		this.refreshReactiveState();
		this.mesh?.broadcastOps([op]);
	}

	async updateProfile(displayName: string, avatarColor: string): Promise<void> {
		if (!this.engine || !this.identity) return;
		const trimmed = displayName.trim() || 'Me';
		this.engine.setDisplayName(trimmed, avatarColor);
		const updated: LocalIdentity = {
			...this.identity,
			displayName: trimmed,
			avatarColor
		};
		this.identity = updated;
		await this.persistence.saveIdentity(updated);
		const op = await this.engine.createLocalOp({
			type: 'peer.profile',
			displayName: trimmed,
			avatarColor
		});
		await this.commitLocalOp(op);
	}

	async createEntry(input: {
		kind: EntryKind;
		title: string;
		body: string;
		status?: EntryStatus;
		tags?: string[];
		date?: string | null;
		endDate?: string | null;
		time?: string | null;
		location?: string | null;
		color?: EntryColor;
		checklist?: string[];
	}): Promise<string> {
		if (!this.engine) throw new Error('Store not initialized');
		const entryId = crypto.randomUUID();
		const op = await this.engine.createLocalOp({
			type: 'entry.create',
			entryId,
			kind: input.kind,
			title: input.title.trim() || 'Untitled',
			body: input.body,
			status: input.status ?? (input.kind === 'idea' ? 'spark' : 'planned'),
			tags: (input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
			date: input.date || null,
			endDate: input.endDate || null,
			time: input.time || null,
			location: input.location?.trim() || null,
			color: input.color ?? defaultColorForKind(input.kind),
			checklist: (input.checklist ?? [])
				.map((text) => text.trim())
				.filter(Boolean)
				.map((text) => ({ id: crypto.randomUUID(), text, done: false }))
		});
		await this.commitLocalOp(op);
		return entryId;
	}

	async updateEntry(entryId: string, fields: UpdatableEntryFields): Promise<void> {
		if (!this.engine) return;
		const op = await this.engine.createLocalOp({
			type: 'entry.update',
			entryId,
			fields
		});
		await this.commitLocalOp(op);
	}

	async deleteEntry(entryId: string): Promise<void> {
		if (!this.engine) return;
		const op = await this.engine.createLocalOp({
			type: 'entry.delete',
			entryId,
			deleted: true
		});
		await this.commitLocalOp(op);
	}

	async addChecklistItem(entryId: string, text: string): Promise<void> {
		if (!this.engine || !text.trim()) return;
		const op = await this.engine.createLocalOp({
			type: 'checklist.add',
			entryId,
			itemId: crypto.randomUUID(),
			text: text.trim()
		});
		await this.commitLocalOp(op);
	}

	async toggleChecklistItem(entryId: string, itemId: string, done: boolean): Promise<void> {
		if (!this.engine) return;
		const op = await this.engine.createLocalOp({
			type: 'checklist.toggle',
			entryId,
			itemId,
			done
		});
		await this.commitLocalOp(op);
	}

	async removeChecklistItem(entryId: string, itemId: string): Promise<void> {
		if (!this.engine) return;
		const op = await this.engine.createLocalOp({
			type: 'checklist.remove',
			entryId,
			itemId
		});
		await this.commitLocalOp(op);
	}

	async toggleVote(entryId: string): Promise<void> {
		if (!this.engine || !this.identity) return;
		const entry = this.entries.find((e) => e.id === entryId);
		const alreadyVoted = entry ? entry.votes.includes(this.identity.nodeId) : false;
		const op = await this.engine.createLocalOp({
			type: 'entry.vote',
			entryId,
			voted: !alreadyVoted
		});
		await this.commitLocalOp(op);
	}

	async addComment(entryId: string, body: string): Promise<void> {
		if (!this.engine || !body.trim()) return;
		const op = await this.engine.createLocalOp({
			type: 'comment.add',
			entryId,
			commentId: crypto.randomUUID(),
			body: body.trim()
		});
		await this.commitLocalOp(op);
	}

	// WebRTC P2P QR Pairing Controls
	setOfflineLanOnly(enabled: boolean): void {
		this.offlineLanOnly = enabled;
		this.mesh?.setOfflineLanOnly(enabled);
	}

	async createPairingOffer(): Promise<PendingOffer> {
		if (!this.mesh) throw new Error('P2P mesh not ready');
		return this.mesh.createOffer();
	}

	async acceptPairingOffer(code: string): Promise<PendingAnswer> {
		if (!this.mesh) throw new Error('P2P mesh not ready');
		return this.mesh.acceptOfferAndCreateAnswer(code);
	}

	async completePairingWithAnswer(connectionId: string, answerCode: string): Promise<void> {
		if (!this.mesh) throw new Error('P2P mesh not ready');
		return this.mesh.completeOfferWithAnswer(connectionId, answerCode);
	}

	disconnectPeer(connectionId: string): void {
		this.mesh?.disconnectPeer(connectionId);
	}

	triggerSyncNow(): void {
		this.mesh?.triggerSyncAll();
		this.pushLog('Requested anti-entropy sync with connected peers');
	}

	async loadStarterExamples(): Promise<void> {
		const today = new Date();
		const fmt = (offsetDays: number) => {
			const d = new Date(today);
			d.setDate(d.getDate() + offsetDays);
			return d.toISOString().slice(0, 10);
		};

		await this.createEntry({
			kind: 'plan',
			title: 'Autumn Coastal Weekend Getaway',
			body: `Let's escape to the coast for two quiet nights!

:::tip[Booking Window]
If we reserve the cedar cabin before **Thursday**, we get the fireplace bundle included.
:::

### Rough Itinerary
- **Friday evening**: Drive out after work, stop for wood-fired pizza
- **Saturday morning**: Tide-pool walk + bakery coffee
- **Sunday**: Slow breakfast and scenic drive home`,
			status: 'planned',
			tags: ['travel', 'weekend'],
			date: fmt(5),
			endDate: fmt(7),
			location: 'Mendocino Coast',
			color: 'terracotta',
			checklist: [
				'Confirm cabin check-in time',
				'Pack rain jackets & hiking boots',
				'Download offline coastal trail map'
			]
		});

		await this.createEntry({
			kind: 'idea',
			title: 'Backyard Herb & Citrus Corner',
			body: `What if we turn the sunny south fence into raised cedar planters?

:::budget[Rough Estimate]
- Cedar boards & soil: **$140**
- Rosemary, basil, thyme, Meyer lemon tree: **$85**
:::

We can sketch the layout over Sunday coffee and check if the patio hose reaches.`,
			status: 'considering',
			tags: ['home', 'garden'],
			color: 'sage',
			checklist: ['Measure south fence sunlight hours', 'Price cedar beds at local nursery']
		});

		await this.createEntry({
			kind: 'event',
			title: 'Date Night: Handmade Pasta & Jazz',
			body: `Table for two by the patio heaters.

:::note[Babysitter]
Confirmed from **6:15 PM to 10:30 PM** — leave emergency numbers on the fridge.
:::`,
			status: 'planned',
			tags: ['date-night'],
			date: fmt(2),
			time: '19:00',
			location: 'Osteria Bella',
			color: 'plum'
		});
	}
}

function defaultColorForKind(kind: EntryKind): EntryColor {
	switch (kind) {
		case 'idea':
			return 'sage';
		case 'plan':
			return 'terracotta';
		case 'event':
			return 'plum';
		case 'note':
			return 'ochre';
	}
}

export const hearth = new HearthStore();
