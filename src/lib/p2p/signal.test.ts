import { describe, expect, it } from 'vitest';
import {
	buildShareablePairingUrl,
	compactSdp,
	decodeSignal,
	encodeSignal,
	extractSignalCode,
	isHearthSignal
} from './signal';

const SAMPLE_SDP = [
	'v=0',
	'o=- 5249234582934 2 IN IP4 127.0.0.1',
	's=-',
	't=0 0',
	'a=group:BUNDLE 0',
	'a=msid-semantic: WMS',
	'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
	'c=IN IP4 0.0.0.0',
	'a=ice-ufrag:AbCd',
	'a=ice-pwd:1234567890abcdef12345678',
	'a=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99',
	'a=setup:actpass',
	'a=mid:0',
	'a=sctp-port:5000',
	'a=candidate:1 1 udp 2122260223 192.168.1.42 54321 typ host generation 0',
	'a=candidate:2 1 tcp 1518280447 192.168.1.42 9 typ host tcptype active generation 0',
	'a=candidate:3 1 udp 1686052607 203.0.113.10 49152 typ srflx raddr 192.168.1.42 rport 54321 generation 0',
	''
].join('\r\n');

describe('QR WebRTC Signal Codec', () => {
	it('prunes redundant TCP candidates when UDP candidates exist', () => {
		const compacted = compactSdp(SAMPLE_SDP);
		expect(compacted).toContain('udp');
		expect(compacted).not.toContain('tcptype active');
	});

	it('round-trips compressed offer signals compact enough for a single QR code', async () => {
		const encoded = await encodeSignal({
			v: 1,
			type: 'offer',
			sdp: SAMPLE_SDP,
			peerName: 'James',
			nodeId: 'abcdef0123456789'
		});

		expect(encoded.startsWith('HRTH1:')).toBe(true);
		expect(encoded.length).toBeLessThan(650);

		const decoded = await decodeSignal(encoded);
		expect(decoded.type).toBe('offer');
		expect(decoded.peerName).toBe('James');
		expect(decoded.nodeId).toBe('abcdef0123456789');
		expect(decoded.sdp).toContain('a=ice-ufrag:AbCd');
	});

	it('wraps offers in a shareable app URL and decodes directly from the URL hash', async () => {
		const encoded = await encodeSignal({
			v: 1,
			type: 'offer',
			sdp: SAMPLE_SDP,
			peerName: 'James',
			nodeId: 'abcdef0123456789'
		});

		const url = buildShareablePairingUrl('https://mini.long-hen.ts.net:4185/', encoded, 'offer');
		expect(url.startsWith('https://mini.long-hen.ts.net:4185/pair#offer=')).toBe(true);
		expect(isHearthSignal(url)).toBe(true);
		expect(extractSignalCode(url)).toBe(encoded);

		const decoded = await decodeSignal(url);
		expect(decoded.type).toBe('offer');
		expect(decoded.peerName).toBe('James');
		expect(decoded.sdp).toContain('a=ice-ufrag:AbCd');
	});

	it('rejects non-Hearth QR strings', async () => {
		expect(isHearthSignal('https://example.com')).toBe(false);
		await expect(decodeSignal('https://example.com')).rejects.toThrow(
			/Not a valid Hearth QR/i
		);
	});
});
