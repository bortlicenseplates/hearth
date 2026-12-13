import type { ConsensusCheckpoint, LocalIdentity, SignedOp } from '#lib/consensus/types';

const DB_NAME = 'hearth-local-v1';
const DB_VERSION = 1;

const STORE_META = 'meta';
const STORE_OPS = 'ops';
const STORE_CHECKPOINTS = 'checkpoints';

function isIndexedDbAvailable(): boolean {
	return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(STORE_META)) {
				db.createObjectStore(STORE_META);
			}
			if (!db.objectStoreNames.contains(STORE_OPS)) {
				db.createObjectStore(STORE_OPS, { keyPath: 'id' });
			}
			if (!db.objectStoreNames.contains(STORE_CHECKPOINTS)) {
				db.createObjectStore(STORE_CHECKPOINTS, { keyPath: 'epoch' });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

function txDone(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error);
	});
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

export class LocalPersistence {
	private dbPromise: Promise<IDBDatabase> | null = null;
	private memoryMeta = new Map<string, unknown>();
	private memoryOps = new Map<string, SignedOp>();
	private memoryCheckpoints = new Map<number, ConsensusCheckpoint>();

	private getDb(): Promise<IDBDatabase> {
		if (!this.dbPromise) {
			this.dbPromise = openDb();
		}
		return this.dbPromise;
	}

	async loadIdentity(): Promise<LocalIdentity | null> {
		if (!isIndexedDbAvailable()) {
			return (this.memoryMeta.get('identity') as LocalIdentity | undefined) ?? null;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_META, 'readonly');
		const val = await reqResult<LocalIdentity | undefined>(
			tx.objectStore(STORE_META).get('identity')
		);
		return val ?? null;
	}

	async saveIdentity(identity: LocalIdentity): Promise<void> {
		if (!isIndexedDbAvailable()) {
			this.memoryMeta.set('identity', identity);
			return;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_META, 'readwrite');
		tx.objectStore(STORE_META).put(identity, 'identity');
		await txDone(tx);
	}

	async getMeta<T>(key: string): Promise<T | null> {
		if (!isIndexedDbAvailable()) {
			return (this.memoryMeta.get(key) as T | undefined) ?? null;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_META, 'readonly');
		const val = await reqResult<T | undefined>(tx.objectStore(STORE_META).get(key));
		return val ?? null;
	}

	async setMeta<T>(key: string, value: T): Promise<void> {
		if (!isIndexedDbAvailable()) {
			this.memoryMeta.set(key, value);
			return;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_META, 'readwrite');
		tx.objectStore(STORE_META).put(value, key);
		await txDone(tx);
	}

	async loadAllOps(): Promise<SignedOp[]> {
		if (!isIndexedDbAvailable()) {
			return Array.from(this.memoryOps.values());
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_OPS, 'readonly');
		return reqResult<SignedOp[]>(tx.objectStore(STORE_OPS).getAll());
	}

	async saveOps(ops: SignedOp[]): Promise<void> {
		if (ops.length === 0) return;
		if (!isIndexedDbAvailable()) {
			for (const op of ops) this.memoryOps.set(op.id, op);
			return;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_OPS, 'readwrite');
		const store = tx.objectStore(STORE_OPS);
		for (const op of ops) {
			store.put(op);
		}
		await txDone(tx);
	}

	async loadLatestCheckpoint(): Promise<ConsensusCheckpoint | null> {
		if (!isIndexedDbAvailable()) {
			const all = Array.from(this.memoryCheckpoints.values());
			all.sort((a, b) => b.epoch - a.epoch);
			return all[0] ?? null;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_CHECKPOINTS, 'readonly');
		const all = await reqResult<ConsensusCheckpoint[]>(tx.objectStore(STORE_CHECKPOINTS).getAll());
		all.sort((a, b) => b.epoch - a.epoch);
		return all[0] ?? null;
	}

	async saveCheckpoint(checkpoint: ConsensusCheckpoint): Promise<void> {
		if (!isIndexedDbAvailable()) {
			this.memoryCheckpoints.set(checkpoint.epoch, checkpoint);
			return;
		}
		const db = await this.getDb();
		const tx = db.transaction(STORE_CHECKPOINTS, 'readwrite');
		tx.objectStore(STORE_CHECKPOINTS).put(checkpoint);
		await txDone(tx);
	}

	async clearAll(): Promise<void> {
		if (!isIndexedDbAvailable()) {
			this.memoryMeta.clear();
			this.memoryOps.clear();
			this.memoryCheckpoints.clear();
			return;
		}
		const db = await this.getDb();
		const tx = db.transaction([STORE_META, STORE_OPS, STORE_CHECKPOINTS], 'readwrite');
		tx.objectStore(STORE_META).clear();
		tx.objectStore(STORE_OPS).clear();
		tx.objectStore(STORE_CHECKPOINTS).clear();
		await txDone(tx);
	}
}
