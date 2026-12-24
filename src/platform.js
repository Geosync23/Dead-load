// Everything that depends on where the game runs: browser, claude.ai page, or an Android app around a WebView.
// An app only has to add one object before the page loads (all optional, all may return a promise):
//   window.DeadLoadNative = {
//     saveFile(name, text, mime) -> 'saved' | 'shared' | 'cancelled',   e.g. ACTION_CREATE_DOCUMENT or a share sheet
//     openFile(extension)        -> text | null,                         e.g. ACTION_OPEN_DOCUMENT
//     storeGet(key) -> string|null, storeSet(key, string), storeDel(key), storeKeys(prefix) -> string[] }
// With Android's addJavascriptInterface (which is synchronous and strings only) return arrays as JSON text; for results that come later,
// call window.DeadLoadNativeResult(id, value) with the id the game passed as last argument.
const N = () => window.DeadLoadNative, P = 'deadload.file.', MIME = 'application/json';
let seq = 0; const waiting = new Map(); window.DeadLoadNativeResult = (id, v) => { const f = waiting.get(+id); waiting.delete(+id); f && f(v); };
/** call a native function that answers directly, with a promise, or later through DeadLoadNativeResult (it then returns the text "later") */
async function native(fn, ...a) { const id = ++seq, late = new Promise(r => waiting.set(id, r)), v = await N()[fn](...a, id); if (v === 'later') return late; waiting.delete(id); return v; }
const use = async (name, ms = 4000) => { try { return window.claude?.use ? await Promise.race([window.claude.use(name), new Promise(r => setTimeout(r, ms, null))]) : null; } catch { return null; } };

// ---- storage: app, else localStorage, else the page's private database, else memory
const local = (() => { try { const k = P + 'probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return null; } })();
const mem = new Map(); let cloud;
const col = () => cloud || (cloud = (async () => { if (local || N()?.storeGet) return null; const db = await use('db', 8000), user = db && await use('user', 8000); try { const id = user && await user.id(); return id ? db.collection('data/users/' + id) : null; } catch { return null; } })());
const docId = k => k.replace(/[^\w-]/g, '_').slice(0, 100);
const store = {
  durable: !!(local || window.DeadLoadNative?.storeSet),
  async get(k) {
    try { if (N()?.storeGet) { const v = await native('storeGet', P + k); return v ? JSON.parse(v) : null; } if (local) { const v = local.getItem(P + k); return v ? JSON.parse(v) : null; }
      const c = await col(); if (c) { store.durable = true; const s = await c.doc(docId(k)).get(); if (s.exists) return JSON.parse(s.data().v); return mem.get(k) ?? null; } } catch (e) { console.warn('read', e); }
    return mem.get(k) ?? null; },
  /** returns false when it could only be kept for this visit */
  async set(k, v) {
    mem.set(k, v); const t = JSON.stringify(v);
    try { if (N()?.storeSet) { await native('storeSet', P + k, t); return true; } if (local) { local.setItem(P + k, t); return true; } const c = await col(); if (c) { await c.doc(docId(k)).set({ k, v: t }); store.durable = true; return true; } } catch (e) { console.warn('write', e); } return false; },
  async del(k) { mem.delete(k); try { if (N()?.storeDel) await native('storeDel', P + k); else if (local) local.removeItem(P + k); else { const c = await col(); if (c) await c.doc(docId(k)).delete(); } } catch (e) { console.warn('delete', e); } },
  async keys(prefix = '') {
    try { if (N()?.storeKeys) { const v = await native('storeKeys', P + prefix); return (typeof v === 'string' ? JSON.parse(v) : v).map(k => k.replace(P, '')); } if (local) return Object.keys(local).filter(k => k.startsWith(P + prefix)).map(k => k.slice(P.length));
      const c = await col(); if (c) { const s = await c.get(); return [...new Set([...s.docs.map(d => d.data().k), ...mem.keys()])].filter(k => k?.startsWith(prefix)); } } catch (e) { console.warn('list', e); }
    return [...mem.keys()].filter(k => k.startsWith(prefix)); },
};

// ---- files
async function copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} t.remove(); return ok; } }
async function exportFile(name, text) {
  name = name.replace(/[^\w .()-]+/g, '-').slice(0, 80);
  if (N()?.saveFile) try { return await native('saveFile', name, text, MIME) || 'saved'; } catch { return 'failed'; }
  const dl = await use('downloads', 2500); if (dl) try { await dl.save({ filename: name, data: text }); return 'saved'; } catch (e) { if (/declin|cancel|abort|denied/i.test(e?.code + ' ' + e?.message)) return 'cancelled'; }
  if (!window.claude?.use && window.top === window) try { // a page of its own: share sheet on phones, download elsewhere
    const f = new File([text], name, { type: MIME }); if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); return 'saved'; } catch {}
  return await copy(text) ? 'copied' : 'failed';
}
function importFile() {
  if (N()?.openFile) return native('openFile', 'deadload').catch(() => null);
  return new Promise(done => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.deadload,.json,.txt,application/json,text/plain,application/octet-stream'; i.style.display = 'none'; document.body.append(i);
    const end = v => { i.remove(); done(v); }; i.onchange = async () => { const f = i.files?.[0]; if (!f || f.size > 2e7) return end(null); try { end(await f.text()); } catch { end(null); } }; i.oncancel = () => end(null); i.click(); });
}
const pasteText = async () => { try { return await navigator.clipboard.readText(); } catch { return null; } };
export const platform = { store, exportFile, importFile, pasteText, copyText: copy, get app() { return !!N(); } };
