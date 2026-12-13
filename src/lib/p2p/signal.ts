import { base64UrlToBytes, bytesToBase64Url } from '#lib/consensus/crypto';

export interface SignalPayload {
	v: 1;
	type: 'offer' | 'answer';
	sdp: string;
	peerName: string;
	nodeId: string;
}

const PREFIX_COMPRESSED = 'HRTH1:';
const PREFIX_PLAIN = 'HRTH0:';

/**
 * Lightly trims redundant non-UDP ICE candidates when UDP candidates exist,
 * keeping the SDP 100% browser-valid while shrinking QR code density significantly.
 */
export function compactSdp(rawSdp: string): string {
	const lines = rawSdp.replace(/\r\n/g, '\n').split('\n');
	const candidateLines = lines.filter((l) => l.startsWith('a=candidate:'));
	const hasUdpCandidate = candidateLines.some((l) => /\budp\b/i.test(l));

	let keptCandidates = 0;
	const MAX_CANDIDATES = 8;

	const filtered = lines.filter((line) => {
		if (!line.startsWith('a=candidate:')) return true;
		if (hasUdpCandidate && /\btcp\b/i.test(line)) return false;
		if (keptCandidates >= MAX_CANDIDATES) return false;
		keptCandidates++;
		return true;
	});

	return filtered.join('\r\n');
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array> {
	const cs = new CompressionStream('deflate-raw');
	const writer = cs.writable.getWriter();
	await writer.write(input as BufferSource);
	await writer.close();
	const buf = await new Response(cs.readable).arrayBuffer();
	return new Uint8Array(buf);
}

async function inflateRaw(input: Uint8Array): Promise<Uint8Array> {
	const ds = new DecompressionStream('deflate-raw');
	const writer = ds.writable.getWriter();
	await writer.write(input as BufferSource);
	await writer.close();
	const buf = await new Response(ds.readable).arrayBuffer();
	return new Uint8Array(buf);
}

export async function encodeSignal(payload: SignalPayload): Promise<string> {
	const compact: SignalPayload = {
		v: 1,
		type: payload.type,
		sdp: compactSdp(payload.sdp),
		peerName: payload.peerName.slice(0, 32),
		nodeId: payload.nodeId
	};
	const jsonBytes = new TextEncoder().encode(JSON.stringify(compact));

	if (typeof CompressionStream !== 'undefined') {
		const compressed = await deflateRaw(jsonBytes);
		return PREFIX_COMPRESSED + bytesToBase64Url(compressed);
	}
	return PREFIX_PLAIN + bytesToBase64Url(jsonBytes);
}

export async function decodeSignal(raw: string): Promise<SignalPayload> {
	const trimmed = raw.trim();
	let bytes: Uint8Array;

	if (trimmed.startsWith(PREFIX_COMPRESSED)) {
		if (typeof DecompressionStream === 'undefined') {
			throw new Error('This browser does not support DecompressionStream for compressed QR codes.');
		}
		const compressed = base64UrlToBytes(trimmed.slice(PREFIX_COMPRESSED.length));
		bytes = await inflateRaw(compressed);
	} else if (trimmed.startsWith(PREFIX_PLAIN)) {
		bytes = base64UrlToBytes(trimmed.slice(PREFIX_PLAIN.length));
	} else {
		throw new Error('Not a valid Hearth QR connection code.');
	}

	const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SignalPayload>;
	if (
		parsed.v !== 1 ||
		(parsed.type !== 'offer' && parsed.type !== 'answer') ||
		typeof parsed.sdp !== 'string' ||
		typeof parsed.nodeId !== 'string'
	) {
		throw new Error('Malformed Hearth QR signal payload.');
	}

	return {
		v: 1,
		type: parsed.type,
		sdp: parsed.sdp,
		peerName: typeof parsed.peerName === 'string' ? parsed.peerName : 'Partner',
		nodeId: parsed.nodeId
	};
}
