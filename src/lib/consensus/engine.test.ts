import { describe, expect, it } from 'vitest';
import { generateIdentity } from './crypto';
import { ConsensusEngine, reduceFeedState } from './engine';
import { PeerConsensusSession, type WireMessage } from '../p2p/protocol';

describe('Merkle-DAG Consensus Engine & P2P Agreement', () => {
	it('verifies signatures and rejects tampered operations', async () => {
		const aliceId = await generateIdentity('Alice');
		const bobId = await generateIdentity('Bob');

		const alice = new ConsensusEngine(aliceId);
		const bob = new ConsensusEngine(bobId);
		await alice.init();
		await bob.init();

		const op = await alice.createLocalOp({
			type: 'entry.create',
			entryId: 'trip-1',
			kind: 'plan',
			title: 'Paris Weekend',
			body: 'Croissants and museums',
			status: 'planned',
			tags: ['travel'],
			date: '2026-10-12',
			endDate: null,
			time: null,
			location: 'Paris',
			color: 'terracotta',
			checklist: []
		});

		// Tamper with payload without re-signing
		const tampered = {
			...op,
			payload: { ...op.payload, title: 'Hacked Title' }
		};

		const badResult = await bob.ingestRemoteOps([tampered]);
		expect(badResult.accepted).toHaveLength(0);
		expect(badResult.rejected).toEqual([op.id]);

		const goodResult = await bob.ingestRemoteOps([op]);
		expect(goodResult.accepted).toHaveLength(1);
		expect(bob.getState().entries['trip-1'].title).toBe('Paris Weekend');
	});

	it('converges deterministically on concurrent offline edits regardless of delivery order', async () => {
		const aliceId = await generateIdentity('Alice');
		const bobId = await generateIdentity('Bob');

		const alice = new ConsensusEngine(aliceId);
		const bob = new ConsensusEngine(bobId);
		await alice.init();
		await bob.init();

		// Initial shared plan created by Alice
		const createOp = await alice.createLocalOp({
			type: 'entry.create',
			entryId: 'cabin',
			kind: 'plan',
			title: 'Coastal Cabin',
			body: 'Bring books',
			status: 'considering',
			tags: ['weekend'],
			date: '2026-11-01',
			endDate: null,
			time: null,
			location: 'Coast',
			color: 'terracotta',
			checklist: [
				{ id: 'c1', text: 'Pack jackets', done: false },
				{ id: 'c2', text: 'Buy firewood', done: false }
			]
		});
		await bob.ingestRemoteOps([createOp]);

		// Now BOTH go offline and edit the same plan concurrently!
		const a1 = await alice.createLocalOp({
			type: 'checklist.toggle',
			entryId: 'cabin',
			itemId: 'c1',
			done: true
		});
		const a2 = await alice.createLocalOp({
			type: 'entry.vote',
			entryId: 'cabin',
			voted: true
		});
		const a3 = await alice.createLocalOp({
			type: 'entry.update',
			entryId: 'cabin',
			fields: { status: 'planned' }
		});

		const b1 = await bob.createLocalOp({
			type: 'checklist.toggle',
			entryId: 'cabin',
			itemId: 'c2',
			done: true
		});
		const b2 = await bob.createLocalOp({
			type: 'comment.add',
			entryId: 'cabin',
			commentId: 'msg-1',
			body: 'I will grab coffee beans too!'
		});
		const b3 = await bob.createLocalOp({
			type: 'entry.vote',
			entryId: 'cabin',
			voted: true
		});

		// Deliver in completely reversed / shuffled order with duplicates
		const forward = await reduceFeedState([createOp, a1, a2, a3, b1, b2, b3]);
		const reversedWithDupes = await reduceFeedState([b3, a3, b2, a2, b1, a1, createOp, a1, b2]);

		expect(forward.stateRoot).toBe(reversedWithDupes.stateRoot);
		expect(forward.entries['cabin'].checklist.every((item) => item.done)).toBe(true);
		expect(forward.entries['cabin'].votes).toHaveLength(2);
		expect(forward.entries['cabin'].comments).toHaveLength(1);
		expect(forward.entries['cabin'].status).toBe('planned');
	});

	it('reaches multi-peer signed consensus over PeerConsensusSession and advances epochs', async () => {
		const aliceId = await generateIdentity('Alice');
		const bobId = await generateIdentity('Bob');

		const alice = new ConsensusEngine(aliceId);
		const bob = new ConsensusEngine(bobId);
		await alice.init();
		await bob.init();

		// Both create independent offline entries before ever pairing
		await alice.createLocalOp({
			type: 'entry.create',
			entryId: 'idea-garden',
			kind: 'idea',
			title: 'Herb Garden',
			body: 'Basil + rosemary on the deck',
			status: 'spark',
			tags: ['home'],
			date: null,
			endDate: null,
			time: null,
			location: null,
			color: 'sage',
			checklist: []
		});

		await bob.createLocalOp({
			type: 'entry.create',
			entryId: 'event-dinner',
			kind: 'event',
			title: 'Anniversary Dinner',
			body: '7:30pm reservation',
			status: 'planned',
			tags: ['date-night'],
			date: '2026-12-20',
			endDate: null,
			time: '19:30',
			location: 'Bistro',
			color: 'plum',
			checklist: []
		});

		expect(alice.getStatus().inConsensus).toBe(false);
		expect(bob.getStatus().inConsensus).toBe(false);

		// Wire up in-memory async message queue simulating WebRTC DataChannel
		const queue: Array<{ to: 'alice' | 'bob'; msg: WireMessage }> = [];
		const aliceSession = new PeerConsensusSession(alice, {
			send: (msg) => queue.push({ to: 'bob', msg })
		});
		const bobSession = new PeerConsensusSession(bob, {
			send: (msg) => queue.push({ to: 'alice', msg })
		});

		const pump = async () => {
			let safety = 0;
			while (queue.length > 0 && safety++ < 100) {
				const next = queue.shift()!;
				if (next.to === 'alice') {
					await aliceSession.handleMessage(next.msg);
				} else {
					await bobSession.handleMessage(next.msg);
				}
			}
		};

		// Open channel -> both send hello
		aliceSession.start();
		bobSession.start();
		await pump();

		// Both peers must now have identical stateRoot, both entries, and committed Epoch 1 consensus
		expect(alice.getState().stateRoot).toBe(bob.getState().stateRoot);
		expect(Object.keys(alice.getState().entries).sort()).toEqual([
			'event-dinner',
			'idea-garden'
		]);
		expect(alice.getStatus().inConsensus).toBe(true);
		expect(bob.getStatus().inConsensus).toBe(true);
		expect(alice.getLatestCheckpoint()?.epoch).toBe(1);
		expect(bob.getLatestCheckpoint()?.epoch).toBe(1);
		expect(Object.keys(alice.getLatestCheckpoint()?.votes ?? {})).toHaveLength(2);
		expect(alice.getState().entries['idea-garden'].consensusState).toBe('consensus');
		expect(bob.getState().entries['event-dinner'].consensusState).toBe('consensus');

		// Live edit while connected -> broadcasts & reaches Epoch 2 consensus
		const liveOp = await alice.createLocalOp({
			type: 'entry.vote',
			entryId: 'event-dinner',
			voted: true
		});
		expect(alice.getStatus().inConsensus).toBe(false);
		aliceSession.broadcastLocalOps([liveOp]);
		await pump();

		expect(alice.getState().stateRoot).toBe(bob.getState().stateRoot);
		expect(alice.getStatus().inConsensus).toBe(true);
		expect(bob.getStatus().inConsensus).toBe(true);
		expect(alice.getLatestCheckpoint()?.epoch).toBe(2);
		expect(bob.getLatestCheckpoint()?.epoch).toBe(2);
	});
});
