// Pure helpers around the parameter table in src/shared/physics.js: slider positions, rounding, words and the text format for copying.
import { PARAMS, byId, cleanPhysics } from '../shared/physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** slider position 0..1 of a value and back; log parameters move by ratio */
export const toPos = (q, v) => clamp(q.log ? Math.log(v / q.min) / Math.log(q.max / q.min) : (v - q.min) / (q.max - q.min), 0, 1);
export const fromPos = (q, t) => q.log ? q.min * Math.pow(q.max / q.min, t) : q.min + (q.max - q.min) * t;
/** the step a finger can mean at this value */
export const stepAt = (q, v) => q.step || (q.log ? (v < 1 ? .01 : v < 10 ? .05 : .5) : Math.pow(10, Math.floor(Math.log10((q.max - q.min) / 90))));
export const snap = (q, v) => { const s = stepAt(q, v); return clamp(Math.round(Math.round(v / s) * s * 1e4) / 1e4, q.min, q.max); };
const digits = v => String(Math.round(v * 1e4) / 1e4);
export const show = (q, v) => digits(v) + (!q.unit ? '' : q.unit === '×' || q.unit === '°' ? q.unit : ' ' + q.unit);
export const valueOf = (set, id) => set[id] ?? byId[id].def;
export const same = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(k => a[k] === b[k]); };
/** ids whose value differs between two sets */
export const changed = (a, b) => PARAMS.filter(q => valueOf(a, q.id) !== valueOf(b, q.id)).map(q => q.id);
/** true when two sets differ in something that only a rebuild can change */
export const needRebuild = (a, b) => changed(a, b).some(id => !byId[id].live);

/** "id = value" lines, readable and pasteable; what follows # is for people */
export function toText(set, about = '') {
  const l = PARAMS.filter(q => set[q.id] !== undefined), w = Math.max(8, ...l.map(q => (q.id + ' = ' + digits(set[q.id])).length));
  return [`# Dead Load physics${about ? ', ' + about : ''}`, l.length ? `# ${l.length} changed, everything else is default` : '# Everything is default', ...l.map(q => `${(q.id + ' = ' + digits(set[q.id])).padEnd(w)}  # ${q.label} (default ${show(q, q.def)})`)].join('\n') + '\n';
}
/** reads that text again, or JSON. { set, n, unknown: [ids], clamped: [ids] } or null when nothing in it makes sense */
export function fromText(text) {
  const raw = {}, unknown = [], clamped = []; let head = /dead load physics/i.test(text || '');
  try { const j = JSON.parse(text), o = j && (j.phys || j); if (o && typeof o === 'object' && !Array.isArray(o)) for (const k in o) if (typeof o[k] === 'number') raw[k] = o[k]; } catch {
    for (const line of String(text || '').split(/[\n;]/)) { const m = line.replace(/#.*/, '').match(/^\s*([A-Za-z]\w*)\s*[=:]\s*(-?\d+(?:[.,]\d+)?(?:e-?\d+)?)\s*\S{0,6}\s*$/); if (m) raw[m[1]] = parseFloat(m[2].replace(',', '.')); }
  }
  for (const k of Object.keys(raw)) { const q = byId[k] || PARAMS.find(p => p.id.toLowerCase() === k.toLowerCase()); if (!q) { unknown.push(k); delete raw[k]; continue; } if (q.id !== k) { raw[q.id] = raw[k]; delete raw[k]; } if (raw[q.id] < q.min || raw[q.id] > q.max) clamped.push(q.id); }
  const n = Object.keys(raw).length; if (!n && !head) return null; return { set: cleanPhysics(raw), n, unknown, clamped };
}
