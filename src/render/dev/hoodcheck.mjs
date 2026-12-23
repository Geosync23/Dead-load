// node src/render/dev/hoodcheck.mjs [--write rows.txt] : measures every street thing in the built city and compares it with src/shared/hood.js
import * as THREE from '../../../vendor/three.module.js'; import { writeFileSync } from 'fs';
const { buildCity } = await import('../city.js'), { HOOD } = await import('../../shared/hood.js'), rows = [], q = v => Math.round(v * 1000) / 1000;
buildCity(new THREE.Scene(), (type, mass, yaw, b, v0) => { const c = Math.cos(yaw), s = Math.sin(yaw), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = v0 * 3; i < b.p.length; i += 3) { const [x, y, z] = b.p.slice(i, i + 3), l = [x * c - z * s, y, x * s + z * c]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], l[k]); hi[k] = Math.max(hi[k], l[k]); } }
  const m = lo.map((v, k) => (v + hi[k]) / 2); rows.push([type, q(m[0] * c + m[2] * s), q(m[1]), q(-m[0] * s + m[2] * c), ...lo.map((v, k) => q(hi[k] - v)), q(yaw), mass]); });
let bad = 0; if (process.argv[2] === '--write') writeFileSync(process.argv[3], rows.map(r => '  ' + JSON.stringify(r).replace(/"/g, "'") + ',').join('\n') + '\n');
else { if (rows.length !== HOOD.things.length) bad++; rows.forEach((r, i) => { const t = HOOD.things[i]; if (!t || t.type !== r[0] || Math.hypot(t.p[0] - r[1], t.p[1] - r[2], t.p[2] - r[3]) > 0.01) bad++; }); }
const n = {}; for (const r of rows) n[r[0]] = (n[r[0]] || 0) + 1; console.log(rows.length, JSON.stringify(n), 'structures', HOOD.structures.length, bad ? 'MISMATCH ' + bad : 'ok');
