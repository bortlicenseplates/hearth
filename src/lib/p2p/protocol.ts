import type { ConsensusEngine } from '#lib/consensus/engine';
import type { ConsensusCheckpoint, ConsensusVote, SignedOp } from '#lib/consensus/types';

export type WireMessage =
	| {
			type: 'hello';
			nodeId: string;
			displayName: string;
			avatarColor: string;
			stateRoot: string;
			heads: string[];
			opIds: string[];
			latestEpoch: number;
	  }
	| {
			type: 'request_ops';
			opIds: string[];
	  }
	| {
			type: 'ops_batch';
			ops: SignedOp[];
	  }
	| {
			type: 'digest';
			stateRoot: string;
			heads: string[];
			opCount: number;
			latestEpoch: number;
	  }
	| {
			type: 'checkpoint_vote';
			vote: ConsensusVote;
	  };

export interface WireTransport {
	send(msg: WireMessage): void;
}

export interface PeerSyncCallbacks {
	onOpsAccepted?: (ops: SignedOp[]) => void | Promise<void>;
	onCheckpointCommitted?: (checkpoint: ConsensusCheckpoint) => void | Promise<void>;
	onPeerIdentified?: (peer: { nodeId: string; displayName: string; avatarColor: string }) => void;
	onLog?: (summary: string) => void;
}

/**
 * Stateful anti-entropy + consensus agreement handler for one WebRTC DataChannel peer.
 * Separated from RTCPeerConnection so it is 100% unit-testable in Node as well as browsers.
 */
export class PeerConsensusSession {
	private engine: ConsensusEngine;
	private transport: WireTransport;
	private callbacks: PeerSyncCallbacks;
	private remoteNodeId: string | null = null;
	private remoteName = 'Partner';
	private remoteEpoch = 0;
	private sentVoteKey: string | null = null;

	constructor(
		engine: ConsensusEngine,
		transport: WireTransport,
		callbacks: PeerSyncCallbacks = {}
	) {
		this.engine = engine;
		this.transport = transport;
		this.callbacks = callbacks;
	}

	start(): void {
		const id = this.engine.getIdentity();
		const state = this.engine.getState();
		const latestEpoch = this.engine.getLatestCheckpoint()?.epoch ?? 0;

		this.transport.send({
			type: 'hello',
			nodeId: id.nodeId,
			displayName: id.displayName,
			avatarColor: id.avatarColor,
			stateRoot: state.stateRoot,
			heads: state.heads,
			opIds: this.engine.getOpIds(),
			latestEpoch
		});
	}

	broadcastLocalOps(ops: SignedOp[]): void {
		if (ops.length === 0) return;
		this.transport.send({
			type: 'ops_batch',
			ops
		});
	}

	private sendDigest(): void {
		const state = this.engine.getState();
		const latestEpoch = this.engine.getLatestCheckpoint()?.epoch ?? 0;
		this.transport.send({
			type: 'digest',
			stateRoot: state.stateRoot,
			heads: state.heads,
			opCount: state.opCount,
			latestEpoch
		});
	}

	private async proposeConsensusIfNeeded(remoteEpoch: number): Promise<void> {
		const status = this.engine.getStatus();
		if (status.opCount === 0) return;
		if (status.inConsensus) return;

		const targetEpoch = Math.max(status.latestCheckpoint?.epoch ?? 0, remoteEpoch) + 1;
		const voteKey = `${targetEpoch}:${status.stateRoot}`;
		if (this.sentVoteKey === voteKey) return;

		const vote = await this.engine.createCheckpointVote(targetEpoch);
		this.sentVoteKey = voteKey;
		this.callbacks.onLog?.(
			`Proposed consensus vote for Epoch ${vote.epoch} (root ${vote.stateRoot.slice(0, 8)})`
		);
		this.transport.send({
			type: 'checkpoint_vote',
			vote
		});
	}

	async handleMessage(msg: WireMessage): Promise<void> {
		switch (msg.type) {
			case 'hello': {
				this.remoteNodeId = msg.nodeId;
				this.remoteName = msg.displayName;
				this.remoteEpoch = msg.latestEpoch;
				this.callbacks.onPeerIdentified?.({
					nodeId: msg.nodeId,
					displayName: msg.displayName,
					avatarColor: msg.avatarColor
				});

				// 1. Ask remote for ops we don't have
				const missingLocally = this.engine.getMissingOpIds(msg.opIds);
				if (missingLocally.length > 0) {
					this.callbacks.onLog?.(
						`Requesting ${missingLocally.length} missing update(s) from ${msg.displayName}`
					);
					this.transport.send({
						type: 'request_ops',
						opIds: missingLocally
					});
				}

				// 2. Proactively push ops remote is missing
				const remoteSet = new Set(msg.opIds);
				const missingRemotely = this.engine.getOpIds().filter((id) => !remoteSet.has(id));
				if (missingRemotely.length > 0) {
					this.callbacks.onLog?.(
						`Sending ${missingRemotely.length} update(s) to ${msg.displayName}`
					);
					this.transport.send({
						type: 'ops_batch',
						ops: this.engine.getOpsByIds(missingRemotely)
					});
				}

				// 3. If state roots already match, move straight to consensus vote
				const localState = this.engine.getState();
				if (
					missingLocally.length === 0 &&
					missingRemotely.length === 0 &&
					msg.stateRoot === localState.stateRoot
				) {
					await this.proposeConsensusIfNeeded(msg.latestEpoch);
				}
				break;
			}

			case 'request_ops': {
				const ops = this.engine.getOpsByIds(msg.opIds);
				if (ops.length > 0) {
					this.transport.send({
						type: 'ops_batch',
						ops
					});
				}
				break;
			}

			case 'ops_batch': {
				const { accepted, rejected } = await this.engine.ingestRemoteOps(msg.ops);
				if (rejected.length > 0) {
					this.callbacks.onLog?.(
						`Rejected ${rejected.length} unverified operation(s) from ${this.remoteName}`
					);
				}
				if (accepted.length > 0) {
					await this.callbacks.onOpsAccepted?.(accepted);
					this.callbacks.onLog?.(
						`Synced ${accepted.length} verified update(s) from ${this.remoteName}`
					);
				}
				this.sendDigest();
				break;
			}

			case 'digest': {
				this.remoteEpoch = Math.max(this.remoteEpoch, msg.latestEpoch);
				const localState = this.engine.getState();

				if (msg.stateRoot === localState.stateRoot && msg.opCount === localState.opCount) {
					await this.proposeConsensusIfNeeded(this.remoteEpoch);
				} else {
					// Still diverged (e.g. concurrent writes mid-sync) — re-exchange full op IDs via hello
					this.start();
				}
				break;
			}

			case 'checkpoint_vote': {
				const res = await this.engine.ingestCheckpointVote(msg.vote);
				if (!res.valid) {
					this.callbacks.onLog?.(`Ignored invalid consensus vote signature from ${this.remoteName}`);
					return;
				}
				if (!res.matchedLocalState) {
					// Peer voted on a different state root — re-sync DAG
					this.start();
					return;
				}

				if (res.ourMatchingVote) {
					const voteKey = `${res.ourMatchingVote.epoch}:${res.ourMatchingVote.stateRoot}`;
					if (this.sentVoteKey !== voteKey) {
						this.sentVoteKey = voteKey;
						this.transport.send({
							type: 'checkpoint_vote',
							vote: res.ourMatchingVote
						});
					}
				}

				if (res.committed) {
					await this.callbacks.onCheckpointCommitted?.(res.committed);
					this.callbacks.onLog?.(
						`Consensus reached · Epoch ${res.committed.epoch} · Root #${res.committed.stateRoot.slice(0, 8)}`
					);
				}
				break;
			}
		}
	}

	getRemoteInfo(): { nodeId: string | null; displayName: string } {
		return {
			nodeId: this.remoteNodeId,
			displayName: this.remoteName
		};
	}
}
