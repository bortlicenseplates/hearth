import type { ConsensusEngine } from '#lib/consensus/engine';
import type { ConsensusCheckpoint, SignedOp } from '#lib/consensus/types';
import { PeerConsensusSession, type WireMessage } from './protocol';
import { decodeSignal, encodeSignal } from './signal';

export type PeerConnectionState = 'connecting' | 'connected' | 'disconnected' | 'failed';

export interface ActivePeerInfo {
	connectionId: string;
	nodeId: string | null;
	displayName: string;
	avatarColor: string;
	state: PeerConnectionState;
	connectedAt: number | null;
}

interface ChunkEnvelope {
	__chunk: true;
	id: string;
	index: number;
	total: number;
	data: string;
}

const CHUNK_SIZE = 12_000;
const ICE_GATHER_TIMEOUT_MS = 2800;

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = ICE_GATHER_TIMEOUT_MS): Promise<void> {
	if (pc.iceGatheringState === 'complete') {
		return Promise.resolve();
	}
	return new Promise((resolve) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			pc.removeEventListener('icegatheringstatechange', onState);
			pc.removeEventListener('icecandidate', onCandidate);
			resolve();
		};
		const onState = () => {
			if (pc.iceGatheringState === 'complete') finish();
		};
		const onCandidate = (e: RTCPeerConnectionIceEvent) => {
			if (e.candidate === null) finish();
		};
		const timer = setTimeout(finish, timeoutMs);
		pc.addEventListener('icegatheringstatechange', onState);
		pc.addEventListener('icecandidate', onCandidate);
	});
}

function sendChunked(channel: RTCDataChannel, msg: WireMessage): void {
	if (channel.readyState !== 'open') return;
	const serialized = JSON.stringify(msg);
	if (serialized.length <= CHUNK_SIZE) {
		channel.send(serialized);
		return;
	}
	const id = crypto.randomUUID();
	const total = Math.ceil(serialized.length / CHUNK_SIZE);
	for (let i = 0; i < total; i++) {
		const env: ChunkEnvelope = {
			__chunk: true,
			id,
			index: i,
			total,
			data: serialized.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
		};
		channel.send(JSON.stringify(env));
	}
}

class ChunkReassembler {
	private buffers = new Map<string, { parts: string[]; received: number; total: number }>();

	push(raw: string): WireMessage | null {
		const parsed = JSON.parse(raw) as WireMessage | ChunkEnvelope;
		if (!('__chunk' in parsed) || !parsed.__chunk) {
			return parsed as WireMessage;
		}
		let entry = this.buffers.get(parsed.id);
		if (!entry) {
			entry = {
				parts: new Array(parsed.total),
				received: 0,
				total: parsed.total
			};
			this.buffers.set(parsed.id, entry);
		}
		if (entry.parts[parsed.index] === undefined) {
			entry.parts[parsed.index] = parsed.data;
			entry.received++;
		}
		if (entry.received === entry.total) {
			this.buffers.delete(parsed.id);
			return JSON.parse(entry.parts.join('')) as WireMessage;
		}
		return null;
	}
}

interface ManagedPeer {
	connectionId: string;
	pc: RTCPeerConnection;
	channel: RTCDataChannel | null;
	session: PeerConsensusSession | null;
	info: ActivePeerInfo;
}

export interface MeshCallbacks {
	onPeersChange: (peers: ActivePeerInfo[]) => void;
	onOpsAccepted: (ops: SignedOp[]) => void | Promise<void>;
	onCheckpointCommitted: (checkpoint: ConsensusCheckpoint) => void | Promise<void>;
	onLog: (message: string) => void;
}

export interface PendingOffer {
	connectionId: string;
	qrCodePayload: string;
	byteLength: number;
}

export interface PendingAnswer {
	connectionId: string;
	qrCodePayload: string;
	byteLength: number;
	remoteName: string;
	remoteNodeId: string;
}

/**
 * Pure WebRTC DataChannel peer manager with serverless QR SDP exchange.
 * Never opens WebSockets, never touches a signaling server.
 */
export class WebRtcMesh {
	private engine: ConsensusEngine;
	private callbacks: MeshCallbacks;
	private peers = new Map<string, ManagedPeer>();
	private offlineLanOnly = false;

	constructor(engine: ConsensusEngine, callbacks: MeshCallbacks) {
		this.engine = engine;
		this.callbacks = callbacks;
	}

	setOfflineLanOnly(enabled: boolean): void {
		this.offlineLanOnly = enabled;
	}

	isOfflineLanOnly(): boolean {
		return this.offlineLanOnly;
	}

	private createPeerConnection(): RTCPeerConnection {
		const iceServers: RTCIceServer[] = this.offlineLanOnly
			? []
			: [{ urls: 'stun:stun.l.google.com:19302' }];
		return new RTCPeerConnection({ iceServers });
	}

	private emitPeers(): void {
		const list = Array.from(this.peers.values()).map((p) => ({ ...p.info }));
		this.callbacks.onPeersChange(list);
	}

	private attachChannel(managed: ManagedPeer, channel: RTCDataChannel): void {
		managed.channel = channel;
		const reassembler = new ChunkReassembler();

		const session = new PeerConsensusSession(
			this.engine,
			{
				send: (msg) => sendChunked(channel, msg)
			},
			{
				onOpsAccepted: (ops) => this.callbacks.onOpsAccepted(ops),
				onCheckpointCommitted: (cp) => this.callbacks.onCheckpointCommitted(cp),
				onPeerIdentified: (peer) => {
					managed.info.nodeId = peer.nodeId;
					managed.info.displayName = peer.displayName;
					managed.info.avatarColor = peer.avatarColor;
					this.emitPeers();
				},
				onLog: (line) => this.callbacks.onLog(line)
			}
		);
		managed.session = session;

		channel.onopen = () => {
			managed.info.state = 'connected';
			managed.info.connectedAt = Date.now();
			this.callbacks.onLog(`WebRTC P2P channel opened with ${managed.info.displayName}`);
			this.emitPeers();
			session.start();
		};

		channel.onmessage = (event) => {
			if (typeof event.data !== 'string') return;
			try {
				const msg = reassembler.push(event.data);
				if (msg) {
					void session.handleMessage(msg);
				}
			} catch (err) {
				this.callbacks.onLog(
					`Failed to process peer message: ${err instanceof Error ? err.message : String(err)}`
				);
			}
		};

		channel.onclose = () => {
			managed.info.state = 'disconnected';
			this.callbacks.onLog(`Disconnected from ${managed.info.displayName}`);
			this.emitPeers();
		};

		channel.onerror = () => {
			managed.info.state = 'failed';
			this.emitPeers();
		};
	}

	private registerPeer(
		connectionId: string,
		pc: RTCPeerConnection,
		displayName = 'Partner',
		nodeId: string | null = null
	): ManagedPeer {
		const managed: ManagedPeer = {
			connectionId,
			pc,
			channel: null,
			session: null,
			info: {
				connectionId,
				nodeId,
				displayName,
				avatarColor: '#4a7c59',
				state: 'connecting',
				connectedAt: null
			}
		};

		pc.onconnectionstatechange = () => {
			if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
				managed.info.state = pc.connectionState === 'failed' ? 'failed' : 'disconnected';
				this.emitPeers();
			} else if (pc.connectionState === 'disconnected') {
				managed.info.state = 'disconnected';
				this.emitPeers();
			}
		};

		this.peers.set(connectionId, managed);
		this.emitPeers();
		return managed;
	}

	/**
	 * Step 1 (Host Device): Create WebRTC Offer + DataChannel, gather ICE candidates,
	 * and return a compact string ready to encode into QR Code #1.
	 */
	async createOffer(): Promise<PendingOffer> {
		const connectionId = crypto.randomUUID();
		const pc = this.createPeerConnection();
		const managed = this.registerPeer(connectionId, pc, 'Waiting for partner…');

		const channel = pc.createDataChannel('hearth-consensus', { ordered: true });
		this.attachChannel(managed, channel);

		const offer = await pc.createOffer();
		await pc.setLocalDescription(offer);
		await waitForIceGathering(pc);

		const localDesc = pc.localDescription;
		if (!localDesc?.sdp) {
			throw new Error('Failed to generate WebRTC offer SDP.');
		}

		const identity = this.engine.getIdentity();
		const qrCodePayload = await encodeSignal({
			v: 1,
			type: 'offer',
			sdp: localDesc.sdp,
			peerName: identity.displayName,
			nodeId: identity.nodeId
		});

		this.callbacks.onLog(`Generated pairing QR offer (${qrCodePayload.length} chars)`);
		return {
			connectionId,
			qrCodePayload,
			byteLength: qrCodePayload.length
		};
	}

	/**
	 * Step 2 (Joining Device): Accept scanned Offer QR code, create Answer + gather ICE,
	 * and return a compact string ready to display as QR Code #2.
	 */
	async acceptOfferAndCreateAnswer(offerCode: string): Promise<PendingAnswer> {
		const signal = await decodeSignal(offerCode);
		if (signal.type !== 'offer') {
			throw new Error('Expected an Offer QR code, but scanned an Answer code instead.');
		}
		if (signal.nodeId === this.engine.getIdentity().nodeId) {
			throw new Error('You scanned your own device QR code! Scan your partner’s device instead.');
		}

		const connectionId = crypto.randomUUID();
		const pc = this.createPeerConnection();
		const managed = this.registerPeer(connectionId, pc, signal.peerName, signal.nodeId);

		pc.ondatachannel = (event) => {
			this.attachChannel(managed, event.channel);
		};

		await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
		const answer = await pc.createAnswer();
		await pc.setLocalDescription(answer);
		await waitForIceGathering(pc);

		const localDesc = pc.localDescription;
		if (!localDesc?.sdp) {
			throw new Error('Failed to generate WebRTC answer SDP.');
		}

		const identity = this.engine.getIdentity();
		const qrCodePayload = await encodeSignal({
			v: 1,
			type: 'answer',
			sdp: localDesc.sdp,
			peerName: identity.displayName,
			nodeId: identity.nodeId
		});

		this.callbacks.onLog(
			`Scanned offer from ${signal.peerName} — show Answer QR to finish pairing`
		);

		return {
			connectionId,
			qrCodePayload,
			byteLength: qrCodePayload.length,
			remoteName: signal.peerName,
			remoteNodeId: signal.nodeId
		};
	}

	/**
	 * Step 3 (Host Device): Scan Joining Device's Answer QR code to complete the direct P2P handshake.
	 */
	async completeOfferWithAnswer(connectionId: string, answerCode: string): Promise<void> {
		const managed = this.peers.get(connectionId);
		if (!managed) {
			throw new Error('No pending pairing offer found. Generate a new QR offer first.');
		}

		const signal = await decodeSignal(answerCode);
		if (signal.type !== 'answer') {
			throw new Error('Expected an Answer QR code from your partner’s device.');
		}

		managed.info.displayName = signal.peerName;
		managed.info.nodeId = signal.nodeId;
		this.emitPeers();

		await managed.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
		this.callbacks.onLog(`Accepted WebRTC answer from ${signal.peerName} — connecting P2P…`);
	}

	broadcastOps(ops: SignedOp[]): void {
		for (const peer of this.peers.values()) {
			if (peer.channel?.readyState === 'open' && peer.session) {
				peer.session.broadcastLocalOps(ops);
			}
		}
	}

	triggerSyncAll(): void {
		for (const peer of this.peers.values()) {
			if (peer.channel?.readyState === 'open' && peer.session) {
				peer.session.start();
			}
		}
	}

	disconnectPeer(connectionId: string): void {
		const peer = this.peers.get(connectionId);
		if (!peer) return;
		try {
			peer.channel?.close();
			peer.pc.close();
		} catch {
			// ignore cleanup errors
		}
		this.peers.delete(connectionId);
		this.emitPeers();
	}

	disconnectAll(): void {
		for (const id of Array.from(this.peers.keys())) {
			this.disconnectPeer(id);
		}
	}
}
