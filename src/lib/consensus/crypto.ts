import type { ConsensusVote, LocalIdentity, SignedOp, UnsignedOp } from './types';

const encoder = new TextEncoder();

export function canonicalJson(value: unknown): string {
	if (value === null || typeof value !== 'object') {
		return JSON.stringify(value);
	}
	if (Array.isArray(value)) {
		return '[' + value.map((item) => canonicalJson(item)).join(',') + ']';
	}
	const obj = value as Record<string, unknown>;
	const keys = Object.keys(obj)
		.filter((k) => obj[k] !== undefined)
		.sort();
	return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}';
}

export function bytesToHex(bytes: Uint8Array): string {
	let out = '';
	for (let i = 0; i < bytes.length; i++) {
		out += bytes[i].toString(16).padStart(2, '0');
	}
	return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
	const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

export async function sha256Hex(input: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
	return bytesToHex(new Uint8Array(digest));
}

export async function deriveNodeId(publicKeyJwk: JsonWebKey): Promise<string> {
	const normalized = {
		crv: publicKeyJwk.crv,
		kty: publicKeyJwk.kty,
		x: publicKeyJwk.x,
		y: publicKeyJwk.y
	};
	const hash = await sha256Hex(canonicalJson(normalized));
	return hash.slice(0, 16);
}

const AVATAR_COLORS = ['#c45d3a', '#4a7c59', '#c48a2c', '#4b6584', '#8e5a7c'];

export async function generateIdentity(
	displayName: string,
	avatarColor?: string
): Promise<LocalIdentity> {
	const keyPair = await crypto.subtle.generateKey(
		{
			name: 'ECDSA',
			namedCurve: 'P-256'
		},
		true,
		['sign', 'verify']
	);

	const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
	const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
	const nodeId = await deriveNodeId(publicKeyJwk);
	const chosenColor =
		avatarColor ?? AVATAR_COLORS[parseInt(nodeId.slice(0, 2), 16) % AVATAR_COLORS.length];

	return {
		nodeId,
		displayName: displayName.trim() || 'Family Member',
		avatarColor: chosenColor,
		publicKeyJwk,
		privateKeyJwk,
		createdAt: Date.now()
	};
}

const signingKeyCache = new Map<string, CryptoKey>();
const verifyKeyCache = new Map<string, CryptoKey>();

async function importSigningKey(privateKeyJwk: JsonWebKey): Promise<CryptoKey> {
	const cacheKey = `${privateKeyJwk.x}:${privateKeyJwk.y}`;
	const cached = signingKeyCache.get(cacheKey);
	if (cached) return cached;
	const key = await crypto.subtle.importKey(
		'jwk',
		privateKeyJwk,
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);
	signingKeyCache.set(cacheKey, key);
	return key;
}

async function importVerifyKey(publicKeyJwk: JsonWebKey): Promise<CryptoKey> {
	const cacheKey = `${publicKeyJwk.x}:${publicKeyJwk.y}`;
	const cached = verifyKeyCache.get(cacheKey);
	if (cached) return cached;
	const key = await crypto.subtle.importKey(
		'jwk',
		publicKeyJwk,
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify']
	);
	verifyKeyCache.set(cacheKey, key);
	return key;
}

export async function signText(privateKeyJwk: JsonWebKey, message: string): Promise<string> {
	const key = await importSigningKey(privateKeyJwk);
	const sig = await crypto.subtle.sign(
		{ name: 'ECDSA', hash: 'SHA-256' },
		key,
		encoder.encode(message)
	);
	return bytesToBase64Url(new Uint8Array(sig));
}

export async function verifyTextSignature(
	publicKeyJwk: JsonWebKey,
	message: string,
	signature: string
): Promise<boolean> {
	try {
		const key = await importVerifyKey(publicKeyJwk);
		const sigBytes = base64UrlToBytes(signature);
		return await crypto.subtle.verify(
			{ name: 'ECDSA', hash: 'SHA-256' },
			key,
			sigBytes as BufferSource,
			encoder.encode(message)
		);
	} catch {
		return false;
	}
}

export async function computeOpId(op: UnsignedOp): Promise<string> {
	const body = {
		authorId: op.authorId,
		authorName: op.authorName,
		hlc: op.hlc,
		parents: [...op.parents].sort(),
		payload: op.payload
	};
	return sha256Hex(canonicalJson(body));
}

export async function signOp(identity: LocalIdentity, unsigned: UnsignedOp): Promise<SignedOp> {
	const parents = [...unsigned.parents].sort();
	const normalized: UnsignedOp = { ...unsigned, parents };
	const id = await computeOpId(normalized);
	const signature = await signText(identity.privateKeyJwk, id);
	return {
		...normalized,
		id,
		signature
	};
}

export async function verifyOp(op: SignedOp): Promise<boolean> {
	const expectedNodeId = await deriveNodeId(op.publicKeyJwk);
	if (expectedNodeId !== op.authorId) return false;
	if (op.hlc.nodeId !== op.authorId) return false;

	const expectedId = await computeOpId({
		authorId: op.authorId,
		authorName: op.authorName,
		publicKeyJwk: op.publicKeyJwk,
		hlc: op.hlc,
		parents: op.parents,
		payload: op.payload
	});
	if (expectedId !== op.id) return false;

	return verifyTextSignature(op.publicKeyJwk, op.id, op.signature);
}

export function voteDigestInput(
	vote: Omit<ConsensusVote, 'signature' | 'publicKeyJwk' | 'voterName' | 'timestamp'>
): string {
	return canonicalJson({
		epoch: vote.epoch,
		stateRoot: vote.stateRoot,
		heads: [...vote.heads].sort(),
		opCount: vote.opCount,
		voterId: vote.voterId
	});
}

export async function signVote(
	identity: LocalIdentity,
	params: { epoch: number; stateRoot: string; heads: string[]; opCount: number }
): Promise<ConsensusVote> {
	const heads = [...params.heads].sort();
	const payload = voteDigestInput({
		epoch: params.epoch,
		stateRoot: params.stateRoot,
		heads,
		opCount: params.opCount,
		voterId: identity.nodeId
	});
	const signature = await signText(identity.privateKeyJwk, payload);
	return {
		epoch: params.epoch,
		stateRoot: params.stateRoot,
		heads,
		opCount: params.opCount,
		voterId: identity.nodeId,
		voterName: identity.displayName,
		publicKeyJwk: identity.publicKeyJwk,
		timestamp: Date.now(),
		signature
	};
}

export async function verifyVote(vote: ConsensusVote): Promise<boolean> {
	const expectedNodeId = await deriveNodeId(vote.publicKeyJwk);
	if (expectedNodeId !== vote.voterId) return false;
	const payload = voteDigestInput({
		epoch: vote.epoch,
		stateRoot: vote.stateRoot,
		heads: vote.heads,
		opCount: vote.opCount,
		voterId: vote.voterId
	});
	return verifyTextSignature(vote.publicKeyJwk, payload, vote.signature);
}
