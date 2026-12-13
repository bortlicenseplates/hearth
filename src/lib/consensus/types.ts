export interface HLC {
	wallMs: number;
	counter: number;
	nodeId: string;
}

export type EntryKind = 'idea' | 'plan' | 'event' | 'note';
export type EntryStatus = 'spark' | 'considering' | 'planned' | 'done';
export type EntryColor = 'terracotta' | 'sage' | 'ochre' | 'slate' | 'plum';

export interface ChecklistItem {
	id: string;
	text: string;
	done: boolean;
	updatedAt: HLC;
	removed: boolean;
}

export interface EntryComment {
	id: string;
	authorId: string;
	authorName: string;
	body: string;
	createdAt: HLC;
}

export interface FeedEntry {
	id: string;
	kind: EntryKind;
	title: string;
	body: string;
	status: EntryStatus;
	tags: string[];
	pinned: boolean;
	date: string | null; // YYYY-MM-DD
	endDate: string | null; // YYYY-MM-DD
	time: string | null; // HH:MM
	location: string | null;
	color: EntryColor;
	checklist: ChecklistItem[];
	votes: string[]; // sorted unique authorIds
	comments: EntryComment[];
	authorId: string;
	authorName: string;
	createdAt: HLC;
	updatedAt: HLC;
	deleted: boolean;
	consensusState: 'local' | 'consensus';
	lastOpId: string;
}

export interface PeerProfile {
	nodeId: string;
	displayName: string;
	avatarColor: string;
	publicKeyJwk: JsonWebKey;
	lastSeenAt: HLC;
}

export type UpdatableEntryFields = Partial<{
	kind: EntryKind;
	title: string;
	body: string;
	status: EntryStatus;
	tags: string[];
	pinned: boolean;
	date: string | null;
	endDate: string | null;
	time: string | null;
	location: string | null;
	color: EntryColor;
}>;

export type OpPayload =
	| {
			type: 'entry.create';
			entryId: string;
			kind: EntryKind;
			title: string;
			body: string;
			status: EntryStatus;
			tags: string[];
			date: string | null;
			endDate: string | null;
			time: string | null;
			location: string | null;
			color: EntryColor;
			checklist: Array<{ id: string; text: string; done: boolean }>;
	  }
	| {
			type: 'entry.update';
			entryId: string;
			fields: UpdatableEntryFields;
	  }
	| {
			type: 'entry.delete';
			entryId: string;
			deleted: boolean;
	  }
	| {
			type: 'checklist.add';
			entryId: string;
			itemId: string;
			text: string;
	  }
	| {
			type: 'checklist.toggle';
			entryId: string;
			itemId: string;
			done: boolean;
	  }
	| {
			type: 'checklist.remove';
			entryId: string;
			itemId: string;
	  }
	| {
			type: 'entry.vote';
			entryId: string;
			voted: boolean;
	  }
	| {
			type: 'comment.add';
			entryId: string;
			commentId: string;
			body: string;
	  }
	| {
			type: 'peer.profile';
			displayName: string;
			avatarColor: string;
	  };

export interface UnsignedOp {
	authorId: string;
	authorName: string;
	publicKeyJwk: JsonWebKey;
	hlc: HLC;
	parents: string[];
	payload: OpPayload;
}

export interface SignedOp extends UnsignedOp {
	id: string;
	signature: string;
}

export interface LocalIdentity {
	nodeId: string;
	displayName: string;
	avatarColor: string;
	publicKeyJwk: JsonWebKey;
	privateKeyJwk: JsonWebKey;
	createdAt: number;
}

export interface ConsensusVote {
	epoch: number;
	stateRoot: string;
	heads: string[];
	opCount: number;
	voterId: string;
	voterName: string;
	publicKeyJwk: JsonWebKey;
	timestamp: number;
	signature: string;
}

export interface ConsensusCheckpoint {
	epoch: number;
	stateRoot: string;
	heads: string[];
	opCount: number;
	committedAt: number;
	votes: Record<string, ConsensusVote>;
	agreedOpIds: string[];
}

export interface MaterializedFeedState {
	entries: Record<string, FeedEntry>;
	peers: Record<string, PeerProfile>;
	opCount: number;
	heads: string[];
	stateRoot: string;
	uncommittedOpIds: string[];
}

export interface ConsensusStatusSnapshot {
	stateRoot: string;
	heads: string[];
	opCount: number;
	uncommittedCount: number;
	inConsensus: boolean;
	latestCheckpoint: ConsensusCheckpoint | null;
	knownPeers: PeerProfile[];
}
