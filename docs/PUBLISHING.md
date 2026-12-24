# Publishing

## The play link
https://claude.ai/artifact/LJUVKyWCfWSuBnyWUidR9h (artifact slug `9c4e380d-9a71-4cec-9f6f-1f17a03184a8`). It opens only for the account that owns it.

To update it from a Claude session of that account: `npm run worker`, then `publish_files` with the slug, the live version as `base_version` (from `get_artifact`) and **only the changed files**, each `as` its path in this repository (for example `src/sim/sim.js`, `vendor/sim-worker.js`). Files not listed are kept. Leave out `test`, `docs`, `src/render/dev`, `src/ui/dev` and `node_modules`.

From another account the link cannot be updated. Create a new artifact from `index.html`, `src` and `vendor`, declare the capabilities below, and write the new link here and in `HANDOFF.md`. Saved setups and replays do not move by themselves; the player can export and import them.

Declared capabilities: `downloads` (export files), `db` and `user` (private storage of saves when the browser gives the page none).

## What the hosted page allows
- A sandboxed frame with a strict content policy: no eval, no requests to other hosts, possibly no origin. Hence the bundled worker loaded from a blob. `test/sandbox.mjs` imitates this.
- `localStorage` may be missing; `platform.js` then uses the page's database.
- Audio only after a gesture.

## Any static server
The game is plain files. `npm start` or any static host works; the server must send `.js` as JavaScript. No special headers are needed.

## Android app (planned)
A WebView around the same files. The app provides `window.DeadLoadNative` before the page loads: `saveFile`, `openFile`, `storeGet`, `storeSet`, `storeDel`, `storeKeys` (all optional, details in `src/platform.js`). `window.DeadLoadBack()` handles the back button and returns true when it closed something. WebGL 2 and WebAssembly SIMD are required.
