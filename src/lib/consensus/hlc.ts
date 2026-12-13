import type { HLC } from './types';

export function createHlc(nodeId: string, nowMs: number = Date.now()): HLC {
	return {
		wallMs: nowMs,
		counter: 0,
		nodeId
	};
}

/**
 * Advance the local Hybrid Logical Clock for a new local operation.
 * Guarantees strict monotonicity even if the system wall clock jumps backwards.
 */
export function tickHlc(clock: HLC, nowMs: number = Date.now()): HLC {
	if (nowMs > clock.wallMs) {
		return {
			wallMs: nowMs,
			counter: 0,
			nodeId: clock.nodeId
		};
	}
	return {
		wallMs: clock.wallMs,
		counter: clock.counter + 1,
		nodeId: clock.nodeId
	};
}

/**
 * Merge a remote HLC into our local clock upon receiving an operation.
 * Ensures any future local event causally follows the received event.
 */
export function receiveHlc(local: HLC, remote: HLC, nowMs: number = Date.now()): HLC {
	const maxWall = Math.max(local.wallMs, remote.wallMs, nowMs);

	if (maxWall === local.wallMs && maxWall === remote.wallMs) {
		return {
			wallMs: maxWall,
			counter: Math.max(local.counter, remote.counter) + 1,
			nodeId: local.nodeId
		};
	}
	if (maxWall === local.wallMs) {
		return {
			wallMs: maxWall,
			counter: local.counter + 1,
			nodeId: local.nodeId
		};
	}
	if (maxWall === remote.wallMs) {
		return {
			wallMs: maxWall,
			counter: remote.counter + 1,
			nodeId: local.nodeId
		};
	}
	return {
		wallMs: maxWall,
		counter: 0,
		nodeId: local.nodeId
	};
}

/**
 * Strict total ordering over HLC timestamps.
 * Returns < 0 if a < b, 0 if equal, > 0 if a > b.
 */
export function compareHlc(a: HLC, b: HLC): number {
	if (a.wallMs !== b.wallMs) return a.wallMs - b.wallMs;
	if (a.counter !== b.counter) return a.counter - b.counter;
	if (a.nodeId < b.nodeId) return -1;
	if (a.nodeId > b.nodeId) return 1;
	return 0;
}

export function isHlcAfter(candidate: HLC, existing: HLC | undefined): boolean {
	if (!existing) return true;
	return compareHlc(candidate, existing) > 0;
}
