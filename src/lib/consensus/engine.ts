import { canonicalJson, sha256Hex, signOp, signVote, verifyOp, verifyVote } from './crypto';
import { compareHlc, createHlc, isHlcAfter, receiveHlc, tickHlc } from './hlc';
import type {
	ChecklistItem,
	ConsensusCheckpoint,
	ConsensusStatusSnapshot,
	ConsensusVote,
	EntryColor,
	EntryComment,
	EntryKind,
	EntryStatus,
	FeedEntry,
	HLC,
	LocalIdentity,
	MaterializedFeedState,
	OpPayload,
	PeerProfile,
	SignedOp
} from './types';

interface LwwField<T> {
	value: T;
	hlc: HLC;
}

interface InternalChecklistItem {
	id: string;
	text: LwwField<string>;
	done: LwwField<boolean>;
	removed: LwwField<boolean>;
	createdAt: HLC;
}

interface InternalEntry {
	id: string;
	kind: LwwField<EntryKind>;
	title: LwwField<string>;
	body: LwwField<string>;
	status: LwwField<EntryStatus>;
	tags: LwwField<string[]>;
	pinned: LwwField<boolean>;
	date: LwwField<string | null>;
	endDate: LwwField<string | null>;
	time: LwwField<string | null>;
	location: LwwField<string | null>;
	color: LwwField<EntryColor>;
	deleted: LwwField<boolean>;
	checklist: Map<string, InternalChecklistItem>;
	votes: Map<string, LwwField<boolean>>;
	comments: Map<string, EntryComment>;
	authorId: string;
	authorName: string;
	createdAt: HLC;
	updatedAt: HLC;
	opIds: Set<string>;
	lastOpId: string;
}

/**
 * Compute DAG frontier (all operation IDs that are not referenced as a parent by another op).
 */
export function computeDagHeads(ops: Iterable<SignedOp>): string[] {
	const allIds = new Set<string>();
	const referencedParents = new Set<string>();

	for (const op of ops) {
		allIds.add(op.id);
		for (const parentId of op.parents) {
			referencedParents.add(parentId);
		}
	}

	const heads: string[] = [];
	for (const id of allIds) {
		if (!referencedParents.has(id)) {
			heads.push(id);
		}
	}
	return heads.sort();
}

/**
 * Collect all operations causally reachable from a given set of DAG heads.
 */
export function collectCausalClosure(
	opsById: Map<string, SignedOp>,
	heads: string[]
): Set<string> {
	const visited = new Set<string>();
	const stack = [...heads];

	while (stack.length > 0) {
		const id = stack.pop()!;
		if (visited.has(id)) continue;
		const op = opsById.get(id);
		if (!op) continue;
		visited.add(id);
		for (const parentId of op.parents) {
			if (!visited.has(parentId) && opsById.has(parentId)) {
				stack.push(parentId);
			}
		}
	}
	return visited;
}

/**
 * Deterministic total order over a set of operations:
 * primarily HLC (wallMs, counter, nodeId), with op.id as final tie-breaker.
 * Because HLC respects causality (parent.hlc < child.hlc), sorting by HLC is a valid
 * topological sort of the Merkle-DAG and is completely independent of arrival order.
 */
export function sortOpsDeterministically(ops: Iterable<SignedOp>): SignedOp[] {
	return Array.from(ops).sort((a, b) => {
		const cmp = compareHlc(a.hlc, b.hlc);
		if (cmp !== 0) return cmp;
		if (a.id < b.id) return -1;
		if (a.id > b.id) return 1;
		return 0;
	});
}

function lwwSet<T>(current: LwwField<T> | undefined, value: T, hlc: HLC): LwwField<T> {
	if (!current || isHlcAfter(hlc, current.hlc)) {
		return { value, hlc };
	}
	return current;
}

function ensureEntry(
	entries: Map<string, InternalEntry>,
	entryId: string,
	op: SignedOp
): InternalEntry {
	let entry = entries.get(entryId);
	if (!entry) {
		const zeroHlc: HLC = { wallMs: 0, counter: 0, nodeId: '' };
		entry = {
			id: entryId,
			kind: { value: 'idea', hlc: zeroHlc },
			title: { value: 'Untitled', hlc: zeroHlc },
			body: { value: '', hlc: zeroHlc },
			status: { value: 'spark', hlc: zeroHlc },
			tags: { value: [], hlc: zeroHlc },
			pinned: { value: false, hlc: zeroHlc },
			date: { value: null, hlc: zeroHlc },
			endDate: { value: null, hlc: zeroHlc },
			time: { value: null, hlc: zeroHlc },
			location: { value: null, hlc: zeroHlc },
			color: { value: 'terracotta', hlc: zeroHlc },
			deleted: { value: false, hlc: zeroHlc },
			checklist: new Map(),
			votes: new Map(),
			comments: new Map(),
			authorId: op.authorId,
			authorName: op.authorName,
			createdAt: op.hlc,
			updatedAt: op.hlc,
			opIds: new Set(),
			lastOpId: op.id
		};
		entries.set(entryId, entry);
	}
	entry.opIds.add(op.id);
	if (compareHlc(op.hlc, entry.updatedAt) >= 0) {
		entry.updatedAt = op.hlc;
		entry.lastOpId = op.id;
	}
	return entry;
}

/**
 * Pure deterministic state machine: maps any set of verified ops + agreed op IDs
 * into the canonical materialized feed state + SHA-256 stateRoot.
 * Commutative, associative, and idempotent over the op set.
 */
export async function reduceFeedState(
	ops: Iterable<SignedOp>,
	agreedOpIds: Set<string> = new Set()
): Promise<MaterializedFeedState> {
	const deduped = new Map<string, SignedOp>();
	for (const op of ops) {
		deduped.set(op.id, op);
	}

	const sortedOps = sortOpsDeterministically(deduped.values());
	const entriesMap = new Map<string, InternalEntry>();
	const peersMap = new Map<string, PeerProfile>();

	for (const op of sortedOps) {
		// Track every participating peer
		const existingPeer = peersMap.get(op.authorId);
		if (!existingPeer || isHlcAfter(op.hlc, existingPeer.lastSeenAt)) {
			peersMap.set(op.authorId, {
				nodeId: op.authorId,
				displayName:
					op.payload.type === 'peer.profile'
						? op.payload.displayName
						: (existingPeer?.displayName ?? op.authorName),
				avatarColor:
					op.payload.type === 'peer.profile'
						? op.payload.avatarColor
						: (existingPeer?.avatarColor ?? '#c45d3a'),
				publicKeyJwk: op.publicKeyJwk,
				lastSeenAt: op.hlc
			});
		}

		const p = op.payload;
		switch (p.type) {
			case 'peer.profile': {
				break;
			}
			case 'entry.create': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				// Earliest creation wins for author/createdAt
				if (compareHlc(op.hlc, entry.createdAt) <= 0) {
					entry.authorId = op.authorId;
					entry.authorName = op.authorName;
					entry.createdAt = op.hlc;
				}
				entry.kind = lwwSet(entry.kind, p.kind, op.hlc);
				entry.title = lwwSet(entry.title, p.title, op.hlc);
				entry.body = lwwSet(entry.body, p.body, op.hlc);
				entry.status = lwwSet(entry.status, p.status, op.hlc);
				entry.tags = lwwSet(entry.tags, [...new Set(p.tags)].sort(), op.hlc);
				entry.date = lwwSet(entry.date, p.date, op.hlc);
				entry.endDate = lwwSet(entry.endDate, p.endDate, op.hlc);
				entry.time = lwwSet(entry.time, p.time, op.hlc);
				entry.location = lwwSet(entry.location, p.location, op.hlc);
				entry.color = lwwSet(entry.color, p.color, op.hlc);
				entry.deleted = lwwSet(entry.deleted, false, op.hlc);

				for (const item of p.checklist) {
					const existingItem = entry.checklist.get(item.id);
					if (!existingItem) {
						entry.checklist.set(item.id, {
							id: item.id,
							text: { value: item.text, hlc: op.hlc },
							done: { value: item.done, hlc: op.hlc },
							removed: { value: false, hlc: op.hlc },
							createdAt: op.hlc
						});
					} else {
						existingItem.text = lwwSet(existingItem.text, item.text, op.hlc);
						existingItem.done = lwwSet(existingItem.done, item.done, op.hlc);
						existingItem.removed = lwwSet(existingItem.removed, false, op.hlc);
					}
				}
				break;
			}
			case 'entry.update': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				const f = p.fields;
				if (f.kind !== undefined) entry.kind = lwwSet(entry.kind, f.kind, op.hlc);
				if (f.title !== undefined) entry.title = lwwSet(entry.title, f.title, op.hlc);
				if (f.body !== undefined) entry.body = lwwSet(entry.body, f.body, op.hlc);
				if (f.status !== undefined) entry.status = lwwSet(entry.status, f.status, op.hlc);
				if (f.tags !== undefined)
					entry.tags = lwwSet(entry.tags, [...new Set(f.tags)].sort(), op.hlc);
				if (f.pinned !== undefined) entry.pinned = lwwSet(entry.pinned, f.pinned, op.hlc);
				if (f.date !== undefined) entry.date = lwwSet(entry.date, f.date, op.hlc);
				if (f.endDate !== undefined) entry.endDate = lwwSet(entry.endDate, f.endDate, op.hlc);
				if (f.time !== undefined) entry.time = lwwSet(entry.time, f.time, op.hlc);
				if (f.location !== undefined) entry.location = lwwSet(entry.location, f.location, op.hlc);
				if (f.color !== undefined) entry.color = lwwSet(entry.color, f.color, op.hlc);
				break;
			}
			case 'entry.delete': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				entry.deleted = lwwSet(entry.deleted, p.deleted, op.hlc);
				break;
			}
			case 'checklist.add': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				const existingItem = entry.checklist.get(p.itemId);
				if (!existingItem) {
					entry.checklist.set(p.itemId, {
						id: p.itemId,
						text: { value: p.text, hlc: op.hlc },
						done: { value: false, hlc: op.hlc },
						removed: { value: false, hlc: op.hlc },
						createdAt: op.hlc
					});
				} else {
					existingItem.text = lwwSet(existingItem.text, p.text, op.hlc);
					existingItem.removed = lwwSet(existingItem.removed, false, op.hlc);
				}
				break;
			}
			case 'checklist.toggle': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				const existingItem = entry.checklist.get(p.itemId);
				if (!existingItem) {
					entry.checklist.set(p.itemId, {
						id: p.itemId,
						text: { value: '', hlc: { wallMs: 0, counter: 0, nodeId: '' } },
						done: { value: p.done, hlc: op.hlc },
						removed: { value: false, hlc: { wallMs: 0, counter: 0, nodeId: '' } },
						createdAt: op.hlc
					});
				} else {
					existingItem.done = lwwSet(existingItem.done, p.done, op.hlc);
				}
				break;
			}
			case 'checklist.remove': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				const existingItem = entry.checklist.get(p.itemId);
				if (!existingItem) {
					entry.checklist.set(p.itemId, {
						id: p.itemId,
						text: { value: '', hlc: { wallMs: 0, counter: 0, nodeId: '' } },
						done: { value: false, hlc: { wallMs: 0, counter: 0, nodeId: '' } },
						removed: { value: true, hlc: op.hlc },
						createdAt: op.hlc
					});
				} else {
					existingItem.removed = lwwSet(existingItem.removed, true, op.hlc);
				}
				break;
			}
			case 'entry.vote': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				const existingVote = entry.votes.get(op.authorId);
				entry.votes.set(op.authorId, lwwSet(existingVote, p.voted, op.hlc));
				break;
			}
			case 'comment.add': {
				const entry = ensureEntry(entriesMap, p.entryId, op);
				if (!entry.comments.has(p.commentId)) {
					entry.comments.set(p.commentId, {
						id: p.commentId,
						authorId: op.authorId,
						authorName: peersMap.get(op.authorId)?.displayName ?? op.authorName,
						body: p.body,
						createdAt: op.hlc
					});
				}
				break;
			}
		}
	}

	// Build canonical entries & consensus-hashable projection
	const entries: Record<string, FeedEntry> = {};
	const hashProjectionEntries: Record<string, unknown> = {};

	const sortedEntryIds = Array.from(entriesMap.keys()).sort();
	for (const id of sortedEntryIds) {
		const raw = entriesMap.get(id)!;
		const checklist: ChecklistItem[] = Array.from(raw.checklist.values())
			.filter((item) => !item.removed.value)
			.sort((a, b) => {
				const cmp = compareHlc(a.createdAt, b.createdAt);
				return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
			})
			.map((item) => ({
				id: item.id,
				text: item.text.value,
				done: item.done.value,
				updatedAt: item.done.hlc.wallMs >= item.text.hlc.wallMs ? item.done.hlc : item.text.hlc,
				removed: false
			}));

		const votes = Array.from(raw.votes.entries())
			.filter(([, field]) => field.value)
			.map(([voterId]) => voterId)
			.sort();

		const comments = Array.from(raw.comments.values()).sort((a, b) => {
			const cmp = compareHlc(a.createdAt, b.createdAt);
			return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
		});

		let allAgreed = raw.opIds.size > 0;
		for (const opId of raw.opIds) {
			if (!agreedOpIds.has(opId)) {
				allAgreed = false;
				break;
			}
		}

		const authorProfile = peersMap.get(raw.authorId);
		const materialized: FeedEntry = {
			id: raw.id,
			kind: raw.kind.value,
			title: raw.title.value,
			body: raw.body.value,
			status: raw.status.value,
			tags: raw.tags.value,
			pinned: raw.pinned.value,
			date: raw.date.value,
			endDate: raw.endDate.value,
			time: raw.time.value,
			location: raw.location.value,
			color: raw.color.value,
			checklist,
			votes,
			comments,
			authorId: raw.authorId,
			authorName: authorProfile?.displayName ?? raw.authorName,
			createdAt: raw.createdAt,
			updatedAt: raw.updatedAt,
			deleted: raw.deleted.value,
			consensusState: allAgreed ? 'consensus' : 'local',
			lastOpId: raw.lastOpId
		};

		entries[id] = materialized;

		// Deterministic state root excludes only UI-local `consensusState` so peers compute identical roots before voting
		hashProjectionEntries[id] = {
			id: materialized.id,
			kind: materialized.kind,
			title: materialized.title,
			body: materialized.body,
			status: materialized.status,
			tags: materialized.tags,
			pinned: materialized.pinned,
			date: materialized.date,
			endDate: materialized.endDate,
			time: materialized.time,
			location: materialized.location,
			color: materialized.color,
			checklist: materialized.checklist,
			votes: materialized.votes,
			comments: materialized.comments,
			authorId: materialized.authorId,
			deleted: materialized.deleted,
			createdAt: materialized.createdAt,
			updatedAt: materialized.updatedAt
		};
	}

	const peers: Record<string, PeerProfile> = {};
	for (const peerId of Array.from(peersMap.keys()).sort()) {
		peers[peerId] = peersMap.get(peerId)!;
	}

	const heads = computeDagHeads(sortedOps);
	const stateRoot = await sha256Hex(
		canonicalJson({
			heads,
			opCount: sortedOps.length,
			entries: hashProjectionEntries
		})
	);

	const uncommittedOpIds = sortedOps
		.filter((op) => !agreedOpIds.has(op.id))
		.map((op) => op.id);

	return {
		entries,
		peers,
		opCount: sortedOps.length,
		heads,
		stateRoot,
		uncommittedOpIds
	};
}

/**
 * Stateful Merkle-DAG + HLC + Signed Checkpoint Consensus Engine.
 */
export class ConsensusEngine {
	private identity: LocalIdentity;
	private clock: HLC;
	private ops = new Map<string, SignedOp>();
	private latestCheckpoint: ConsensusCheckpoint | null = null;
	private pendingVotes = new Map<string, Map<string, ConsensusVote>>(); // key: `${epoch}:${stateRoot}` -> voterId -> vote
	private state: MaterializedFeedState = {
		entries: {},
		peers: {},
		opCount: 0,
		heads: [],
		stateRoot: '',
		uncommittedOpIds: []
	};

	constructor(identity: LocalIdentity) {
		this.identity = identity;
		this.clock = createHlc(identity.nodeId);
	}

	async init(existingOps: SignedOp[] = [], existingCheckpoint: ConsensusCheckpoint | null = null) {
		this.ops.clear();
		for (const op of existingOps) {
			if (await verifyOp(op)) {
				this.ops.set(op.id, op);
				this.clock = receiveHlc(this.clock, op.hlc);
			}
		}

		if (existingCheckpoint) {
			// Verify stored checkpoint votes
			const validVotes: Record<string, ConsensusVote> = {};
			for (const vote of Object.values(existingCheckpoint.votes)) {
				if (await verifyVote(vote)) {
					validVotes[vote.voterId] = vote;
				}
			}
			if (Object.keys(validVotes).length >= 2) {
				this.latestCheckpoint = {
					...existingCheckpoint,
					votes: validVotes
				};
			}
		}

		await this.recomputeState();
	}

	getIdentity(): LocalIdentity {
		return this.identity;
	}

	setDisplayName(displayName: string, avatarColor?: string): void {
		this.identity = {
			...this.identity,
			displayName: displayName.trim() || this.identity.displayName,
			avatarColor: avatarColor ?? this.identity.avatarColor
		};
	}

	getState(): MaterializedFeedState {
		return this.state;
	}

	getLatestCheckpoint(): ConsensusCheckpoint | null {
		return this.latestCheckpoint;
	}

	getStatus(): ConsensusStatusSnapshot {
		return {
			stateRoot: this.state.stateRoot,
			heads: this.state.heads,
			opCount: this.state.opCount,
			uncommittedCount: this.state.uncommittedOpIds.length,
			inConsensus:
				this.latestCheckpoint !== null &&
				this.latestCheckpoint.stateRoot === this.state.stateRoot &&
				this.state.uncommittedOpIds.length === 0,
			latestCheckpoint: this.latestCheckpoint,
			knownPeers: Object.values(this.state.peers)
		};
	}

	getAllOps(): SignedOp[] {
		return sortOpsDeterministically(this.ops.values());
	}

	getOpIds(): string[] {
		return Array.from(this.ops.keys()).sort();
	}

	getOpsByIds(ids: string[]): SignedOp[] {
		const out: SignedOp[] = [];
		for (const id of ids) {
			const op = this.ops.get(id);
			if (op) out.push(op);
		}
		return sortOpsDeterministically(out);
	}

	getMissingOpIds(remoteOpIds: string[]): string[] {
		return remoteOpIds.filter((id) => !this.ops.has(id));
	}

	async createLocalOp(payload: OpPayload): Promise<SignedOp> {
		this.clock = tickHlc(this.clock);
		const parents = computeDagHeads(this.ops.values());
		const signed = await signOp(this.identity, {
			authorId: this.identity.nodeId,
			authorName: this.identity.displayName,
			publicKeyJwk: this.identity.publicKeyJwk,
			hlc: { ...this.clock },
			parents,
			payload
		});

		this.ops.set(signed.id, signed);
		await this.recomputeState();
		return signed;
	}

	async ingestRemoteOps(remoteOps: SignedOp[]): Promise<{
		accepted: SignedOp[];
		rejected: string[];
	}> {
		const accepted: SignedOp[] = [];
		const rejected: string[] = [];

		for (const op of remoteOps) {
			if (this.ops.has(op.id)) continue;
			const valid = await verifyOp(op);
			if (!valid) {
				rejected.push(op.id);
				continue;
			}
			this.ops.set(op.id, op);
			this.clock = receiveHlc(this.clock, op.hlc);
			accepted.push(op);
		}

		if (accepted.length > 0) {
			await this.recomputeState();
		}

		return { accepted, rejected };
	}

	/**
	 * Produce our cryptographic vote for the current deterministic stateRoot & DAG heads.
	 */
	async createCheckpointVote(epochOverride?: number): Promise<ConsensusVote> {
		const currentEpoch = this.latestCheckpoint?.epoch ?? 0;
		const nextEpoch =
			epochOverride !== undefined
				? Math.max(epochOverride, currentEpoch + 1)
				: this.latestCheckpoint?.stateRoot === this.state.stateRoot
					? currentEpoch
					: currentEpoch + 1;

		const vote = await signVote(this.identity, {
			epoch: nextEpoch,
			stateRoot: this.state.stateRoot,
			heads: this.state.heads,
			opCount: this.state.opCount
		});

		this.recordPendingVote(vote);
		return vote;
	}

	private recordPendingVote(vote: ConsensusVote): Map<string, ConsensusVote> {
		const bucketKey = `${vote.epoch}:${vote.stateRoot}`;
		let bucket = this.pendingVotes.get(bucketKey);
		if (!bucket) {
			bucket = new Map();
			this.pendingVotes.set(bucketKey, bucket);
		}
		bucket.set(vote.voterId, vote);
		return bucket;
	}

	/**
	 * Process a peer's checkpoint vote.
	 * If valid and matching our current stateRoot, we also add our own vote and commit
	 * a finalized ConsensusCheckpoint once >= 2 distinct peers agree on the exact same root.
	 */
	async ingestCheckpointVote(vote: ConsensusVote): Promise<{
		valid: boolean;
		matchedLocalState: boolean;
		committed: ConsensusCheckpoint | null;
		ourMatchingVote: ConsensusVote | null;
	}> {
		const valid = await verifyVote(vote);
		if (!valid) {
			return { valid: false, matchedLocalState: false, committed: null, ourMatchingVote: null };
		}

		const bucket = this.recordPendingVote(vote);

		// Check whether this vote matches our current canonical state root
		const localHeadsKey = canonicalJson([...this.state.heads].sort());
		const voteHeadsKey = canonicalJson([...vote.heads].sort());
		const matchedLocalState =
			vote.stateRoot === this.state.stateRoot &&
			vote.opCount === this.state.opCount &&
			localHeadsKey === voteHeadsKey;

		if (!matchedLocalState) {
			return { valid: true, matchedLocalState: false, committed: null, ourMatchingVote: null };
		}

		// Ensure our own signature is in this exact epoch/stateRoot bucket
		let ourMatchingVote = bucket.get(this.identity.nodeId) ?? null;
		if (!ourMatchingVote) {
			ourMatchingVote = await signVote(this.identity, {
				epoch: vote.epoch,
				stateRoot: this.state.stateRoot,
				heads: this.state.heads,
				opCount: this.state.opCount
			});
			bucket.set(this.identity.nodeId, ourMatchingVote);
		}

		// Quorum check: >= 2 distinct verified peers agree on identical (epoch, stateRoot, heads)
		if (bucket.size >= 2) {
			const agreedSet = collectCausalClosure(this.ops, vote.heads);
			const votesRecord: Record<string, ConsensusVote> = {};
			for (const [voterId, v] of bucket.entries()) {
				votesRecord[voterId] = v;
			}

			const checkpoint: ConsensusCheckpoint = {
				epoch: vote.epoch,
				stateRoot: vote.stateRoot,
				heads: [...vote.heads].sort(),
				opCount: vote.opCount,
				committedAt: Date.now(),
				votes: votesRecord,
				agreedOpIds: Array.from(agreedSet).sort()
			};

			if (
				!this.latestCheckpoint ||
				checkpoint.epoch > this.latestCheckpoint.epoch ||
				(checkpoint.epoch === this.latestCheckpoint.epoch &&
					checkpoint.stateRoot === this.latestCheckpoint.stateRoot &&
					Object.keys(checkpoint.votes).length >
						Object.keys(this.latestCheckpoint.votes).length)
			) {
				this.latestCheckpoint = checkpoint;
				await this.recomputeState();
				return {
					valid: true,
					matchedLocalState: true,
					committed: checkpoint,
					ourMatchingVote
				};
			}
		}

		return {
			valid: true,
			matchedLocalState: true,
			committed: null,
			ourMatchingVote
		};
	}

	private async recomputeState(): Promise<void> {
		const agreed = new Set<string>(this.latestCheckpoint?.agreedOpIds ?? []);
		this.state = await reduceFeedState(this.ops.values(), agreed);
	}
}
