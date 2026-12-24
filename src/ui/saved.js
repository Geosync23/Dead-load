// Saved setups (3 slots and the automatic "Last setup") and the replay library: storage, files, and the sheet that shows them.
import { ICONS } from './icons.js';
import { GROUP_COLORS, GROUP_INK } from './groups.js';

export const MAX_REPLAYS = 20, SLOTS = [1, 2, 3];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), num = (v, a, b, d) => Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
const text = (s, d = '') => typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40) || d : d;
const when = t => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
export const clockText = n => { const s = Math.max(0, n) / 60; return s < 60 ? s.toFixed(1) + ' s' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };

/** tape.ui may come from somebody else's file: keep only what we know, in the shape we expect */
export function cleanUI(u) {
  u = u && typeof u === 'object' ? u : {}; const c = u.c4 && typeof u.c4 === 'object' ? u.c4 : null, delays = {}; if (c && c.delays && typeof c.delays === 'object') for (let g = 1; g < 9; g++) if (Number.isFinite(c.delays[g])) delays[g] = num(c.delays[g], 0, 60, 0);
  const run = {}; if (u.run && typeof u.run === 'object') for (const k of ['charges', 'balls', 'cuts', 'swings', 'drops', 'pulls', 'waves', 't']) run[k] = num(u.run[k], 0, 1e5, 0);
  return {
    name: text(u.name), date: num(u.date, 0, 8e15, 0), thumb: typeof u.thumb === 'string' && u.thumb.length < 60000 && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(u.thumb) ? u.thumb : '', by: Array.isArray(u.by) ? Array.from({ length: 9 }, (_, i) => Math.floor(num(u.by[i], 0, 999, 0))) : null, run,
    c4: c && { g: Math.round(num(c.g, 1, 8, 1)), delays, auto: c.auto !== false, gap: num(c.gap, .25, 5, 1), parts: Math.round(num(c.parts, 2, 8, 4)), stagger: num(c.stagger, 0, 1, .12), size: num(c.size, 0, 1, .45), batches: Array.isArray(c.batches) ? c.batches.slice(-400).map(v => Math.round(num(v, 1, 400, 1))) : [] },
  };
}

export function createSaved({ platform, buildings, click, toast, body, makeState, makeReplay, onRestore, onPlay, canSave }) {
  const db = platform.store, name = id => (buildings.find(b => b.id === id) || { name: 'Unknown' }).name; let states = {}, last = null, index = [], tab = 'setups', arm = '', armT = 0, msg = '', pasting = false, loaded = null;
  const load = () => loaded || (loaded = (async () => {
    for (const i of SLOTS) { const t = await db.get('state.' + i); if (t && t.log) { t.ui = cleanUI(t.ui); states[i] = t; } }
    if (!last) { const t = await db.get('last'); if (t && t.log && !last) { t.ui = cleanUI(t.ui); last = t; } } const l = await db.get('replays'); if (Array.isArray(l)) index = l.filter(r => r && r.id).concat(index);
  })().catch(e => console.warn('saved files', e)));
  load();
  const kept = ok => { if (!ok) toast('Kept for this visit only. Export it to keep it.'); return ok; };
  const file = t => `Dead Load ${t.ui.name || name(t.building)}.deadload`;
  async function send(t) {
    const r = await platform.exportFile(file(t), JSON.stringify(t));
    toast({ saved: 'File saved', shared: 'Shared', copied: 'Copied as text. Paste it anywhere to keep it.', cancelled: 'Export cancelled' }[r] || 'Export did not work here'); return r;
  }

  // ---- what is stored --------------------------------------------------------------------------------
  const api = {
    get last() { return last; }, get tab() { return tab; }, export: send, load,
    /** right before every detonation */
    keepLast(t) { last = t; db.set('last', t); },
    async addReplay(t, quiet) {
      await load(); const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5); t.ui.name = t.ui.name || name(t.building); t.ui.date = t.ui.date || Date.now();
      let ok = await db.set('replay.' + id, t); index.unshift({ id, name: t.ui.name, building: t.building, mat: t.mat, phys: t.phys && Object.keys(t.phys).length ? { x: 1 } : undefined, date: t.ui.date, n: t.n, thumb: t.ui.thumb });
      while (index.length > MAX_REPLAYS) { const o = index.pop(); db.del('replay.' + o.id); } ok = await db.set('replays', index) && ok; if (kept(ok) && !quiet) toast('Replay saved'); return id;
    },
    /** text from a file or the clipboard. Returns '' or a sentence saying what is wrong */
    async take(raw) {
      let t; try { t = JSON.parse(raw); } catch { return 'This is not a Dead Load file, or part of it is missing.'; }
      if (!t || t.app !== 'dead-load') return 'This is not a Dead Load file.'; if (t.v > 1) return 'This file comes from a newer version of the game.';
      if (!Array.isArray(t.log) || !(t.n >= 0)) return 'This file is damaged.'; if (!buildings.some(b => b.id === t.building)) return 'This file needs a building this version does not have.';
      const ui = cleanUI(t.ui), kind = t.kind, engine = await import('../sim/tape.js').catch(() => null); // the simulation's own check, step by step
      if (engine) try { t = engine.checkTape(t); } catch (e) { return e.message || 'This file is damaged.'; } t.kind = kind; t.ui = ui;
      await load();
      if (t.kind === 'state') { const i = SLOTS.find(i => !states[i]); if (!i) { onRestore(t); toast('All 3 slots are full, so it was loaded right away.'); return ''; } states[i] = t; t.ui.name = t.ui.name || 'Setup ' + i; kept(await db.set('state.' + i, t)); tab = 'setups'; toast('Added to slot ' + i); }
      else { await api.addReplay(t, true); tab = 'replays'; toast('Replay added'); } msg = ''; pasting = false; paint(); return '';
    },
    open(t) { tab = t || tab; msg = ''; pasting = false; arm = ''; paint(); load().then(paint); },
    /** clicks inside the sheet */
    async click(d, b) {
      if (d.tab) { tab = d.tab; msg = ''; arm = ''; click('toggle'); paint(); return true; }
      if (!d.sv) return false; const i = d.i, act = d.sv, risky = act === 'over' || act === 'del' || act === 'rdel';
      if (risky && arm !== act + i) { arm = act + i; clearTimeout(armT); armT = setTimeout(() => { arm = ''; paint(); }, 3200); click('toggle'); paint(); return true; } arm = ''; click(act === 'load' || act === 'play' ? 'open' : 'click');
      if (act === 'save' || act === 'over') { b.disabled = true; try { const t = await makeState(); t.ui.name = act === 'over' && states[i] ? states[i].ui.name : 'Setup ' + i; states[i] = t; if (kept(await db.set('state.' + i, t))) toast('Saved in slot ' + i); } catch { toast('Saving did not work. Try again.'); } paint(); }
      if (act === 'load') onRestore(i === 'last' ? last : states[i]); if (act === 'exp') await send(states[i]); if (act === 'del') { delete states[i]; db.del('state.' + i); paint(); }
      if (act === 'play' || act === 'rexp') { const t = await db.get('replay.' + i); if (!t || !t.log) { toast('This replay could not be read'); return true; } t.ui = cleanUI(t.ui); const r = index.find(r => r.id === i); if (r) t.ui.name = r.name; if (act === 'play') onPlay(t, i); else await send(t); }
      if (act === 'rdel') { index = index.filter(r => r.id !== i); db.set('replays', index); db.del('replay.' + i); paint(); }
      if (act === 'watch') { const t = await makeReplay().catch(() => null); if (t) onPlay(t); else toast('The recording could not be read'); }
      if (act === 'keep') { b.disabled = true; const t = await makeReplay().catch(() => null); if (t) await api.addReplay(t); else toast('Saving did not work. Try again.'); paint(); }
      if (act === 'import') { const t = await platform.importFile(); if (t != null) { msg = await api.take(t); paint(); } }
      if (act === 'paste') { const t = await platform.pasteText(); if (t && t.trim().startsWith('{')) { msg = await api.take(t); paint(); } else { pasting = true; msg = ''; paint(); const a = body().querySelector('textarea'); if (a) a.focus(); } }
      if (act === 'usetext') { b.disabled = true; const a = body().querySelector('textarea'); msg = a && a.value.trim() ? await api.take(a.value) : 'Paste the text of a file first.'; paint(); }
      return true;
    },
    /** names are plain text fields */
    async rename(input) {
      const i = input.dataset.name, v = text(input.value); if (!v) { paint(); return; } input.value = v;
      if (states[i]) { states[i].ui.name = v; db.set('state.' + i, states[i]); } else { const r = index.find(r => r.id === i); if (r) { r.name = v; db.set('replays', index); const t = await db.get('replay.' + i); if (t && t.log) { t.ui = cleanUI(t.ui); t.ui.name = v; db.set('replay.' + i, t); } } }
    },
  };

  // ---- the sheet ---------------------------------------------------------------------------------------
  const pic = t => t ? `<img class="th" alt="" src="${t}">` : `<span class="th">${ICONS.film}</span>`;
  const field = (i, v) => `<label class="nm"><input type="text" data-name="${i}" value="${esc(v)}" maxlength="40" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="Name"></label>`;
  const made = t => (t.mat && t.mat !== 'default' ? ` in ${t.mat}` : '') + (t.phys && Object.keys(t.phys).length ? ', own physics' : '');
  const groups = by => by && by.some(Boolean) ? `<span class="gs">${by.map((n, g) => n ? `<i class="tn" style="--g:${GROUP_COLORS[g]};--gi:${GROUP_INK[g]}" title="Group ${g}">${n}</i>` : '').join('')}</span>` : '<small>No charges</small>';
  const sure = (act, i, label, icon, word) => arm === act + i ? `<button class="btn hotb" type="button" data-sv="${act}" data-i="${i}">${word}</button>` : icon ? `<button class="btn ic" type="button" data-sv="${act}" data-i="${i}" aria-label="${label}" title="${label}">${icon}</button>` : `<button class="btn" type="button" data-sv="${act}" data-i="${i}">${label}</button>`;
  const slot = i => { const t = states[i]; if (!t) return `<div class="sv empty"><span class="th">${i}</span><div class="sv-t"><b>Slot ${i}</b><small>Empty</small></div><button class="btn" type="button" data-sv="save" data-i="${i}" ${canSave() ? '' : 'disabled'}>Save here</button></div>`;
    return `<div class="sv">${pic(t.ui.thumb)}<div class="sv-t">${field(i, t.ui.name || 'Setup ' + i)}<small>${name(t.building)}${made(t)}, ${when(t.ui.date)}</small>${groups(t.ui.by)}</div><div class="sv-b"><button class="btn dark" type="button" data-sv="load" data-i="${i}">Load</button>${canSave() ? sure('over', i, 'Save over', '', 'Replace it?') : ''}<button class="btn ic" type="button" data-sv="exp" data-i="${i}" aria-label="Export" title="Export">${ICONS.export}</button>${sure('del', i, 'Delete', ICONS.bin, 'Delete?')}</div></div>`; };
  const importer = () => `${msg ? `<p class="imp" role="alert">${esc(msg)}</p>` : ''}${pasting ? '<div class="paste"><textarea rows="3" placeholder="Paste the text of a Dead Load file" aria-label="File text" spellcheck="false"></textarea><button class="btn dark" type="button" data-sv="usetext">Import</button></div>' : ''}<div class="sv-io"><button class="btn" type="button" data-sv="import">${ICONS.import}Import file</button><button class="btn" type="button" data-sv="paste">${ICONS.paste}Paste text</button></div>`;
  function paint() {
    const b = body(); if (!b) return; const top = b.scrollTop, tx = b.querySelector('textarea'), keep = tx ? tx.value : '';
    b.innerHTML = `<div class="tabs" role="tablist"><button type="button" role="tab" data-tab="setups" aria-selected="${tab === 'setups'}">Setups</button><button type="button" role="tab" data-tab="replays" aria-selected="${tab === 'replays'}">Replays</button></div>` + (tab === 'setups'
      ? `<div class="svs">${SLOTS.map(slot).join('')}${last ? `<div class="sv">${pic(last.ui.thumb)}<div class="sv-t"><b>Last setup</b><small>${name(last.building)}, right before you blew it</small>${groups(last.ui.by)}</div><div class="sv-b"><button class="btn dark" type="button" data-sv="load" data-i="last">Run it back</button></div></div>` : ''}</div>${importer()}`
      : `<div class="svs"><div class="sv now"><span class="th">${ICONS.film}</span><div class="sv-t"><b>This run</b><small>${canSave() ? 'Recorded since the building went up.' : 'Save it from the replay bar.'}</small></div>${canSave() ? '<div class="sv-b"><button class="btn dark" type="button" data-sv="watch">Watch</button><button class="btn" type="button" data-sv="keep">Save replay</button></div>' : ''}</div>${index.map(r => `<div class="sv">${pic(r.thumb)}<div class="sv-t">${field(r.id, r.name)}<small class="tn">${name(r.building)}${made(r)}, ${when(r.date)}, ${clockText(r.n)}</small></div><div class="sv-b"><button class="btn dark" type="button" data-sv="play" data-i="${r.id}">Play</button><button class="btn" type="button" data-sv="rexp" data-i="${r.id}">Export</button>${sure('rdel', r.id, 'Delete', ICONS.bin, 'Delete?')}</div></div>`).join('')}${index.length ? '' : '<p class="none">No saved replays yet. Every run is recorded, so save the good ones.</p>'}</div>${importer()}`);
    b.scrollTop = top; const t2 = b.querySelector('textarea'); if (t2) t2.value = keep;
  }
  return api;
}
