# Hearth

A **local-first, peer-to-peer family planning web app** built with **SvelteKit 3**, **Svelte 5**, **mdsvex 1.x**, **IndexedDB**, and **serverless QR WebRTC**.

Share ideas, plans, checklists, notes, and a family calendar with your partner — with **no cloud accounts, no signaling servers, and verifiable consensus state**.

## Highlights

- **Local-First Persistence**: All identities, cryptographically signed operations, and consensus checkpoints live locally in IndexedDB (`hearth-local-v1`).
- **mdsvex 1.x Content Layer**:
  - Build-time `.svx` pages & interactive family templates ([src/content/guide.svx](src/content/guide.svx)) compiled by the `mdsvex` 1.x Vite plugin.
  - Runtime `<Markdown>` rendering via `mdsvex/Markdown.svelte` for user-authored feed entries, including custom directives (`:::tip`, `:::budget`, `:::packing`, `:::note`).
- **Serverless QR WebRTC Only**:
  - Zero signaling servers or WebSockets.
  - Device A generates a compressed WebRTC Offer QR (`HRTH1:` deflate-raw + base64url).
  - Device B scans the Offer QR via camera (`jsqr`) and displays an Answer QR.
  - Device A scans the Answer QR and opens a direct encrypted `RTCDataChannel`.
  - Includes an **Offline LAN Only (No STUN)** toggle and a copy/paste fallback for desktop-to-desktop testing.
- **Consensus State Engine**:
  - Every mutation is an **ECDSA P-256 signed operation** linked in a causal **Merkle-DAG** ordered by a **Hybrid Logical Clock (HLC)**.
  - Deterministic per-field LWW + checklist/vote/comment merge guarantees identical convergence regardless of offline edits or message order.
  - Connected peers run an anti-entropy sync followed by a signed multi-peer **Consensus Checkpoint** round verifying identical SHA-256 **State Roots**.

## Development

```bash
pnpm install
pnpm dev
```

To test on two phones on the same Wi-Fi (camera QR scanning requires HTTPS or `localhost`), expose the dev server over HTTPS or open two separate browser profiles / tabs on `http://localhost:5173` and use the QR / Copy-Paste pairing flow on `/pair`.

## Scripts

- `pnpm dev` — start Vite dev server
- `pnpm test` — run Vitest consensus & QR signal tests
- `pnpm check` — run `svelte-kit sync` and `svelte-check`
- `pnpm build` — build static local-first bundle to `build/`
