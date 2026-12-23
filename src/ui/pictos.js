// Pictograms for the C4 workbench. Plans show a building from above, sections show its floors.
// Filled dots take currentColor (the chosen blast group), the rest is quiet ink.
const W = 34, dim = 'var(--pi,#16181a)';
const wrap = s => `<svg class="pic" viewBox="0 0 ${W} ${W}" aria-hidden="true">${s}</svg>`;
const dot = (x, y, on, r = 3.1) => on ? `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="${dim}" stroke-width="1"/>` : `<circle cx="${x}" cy="${y}" r="1.7" fill="${dim}" opacity=".38"/>`;
const X = [6, 13.3, 20.7, 28], shell = `<rect x="3" y="3" width="28" height="28" rx="1.5" fill="none" stroke="${dim}" stroke-width="1.6" opacity=".75"/>`;
/** plan: hit(i,j) says whether column i,j is charged; core draws the box in the middle */
const plan = (hit, core = 0, extra = '') => wrap(shell + (core ? `<rect x="12.5" y="12.5" width="9" height="9" fill="${core > 1 ? 'currentColor' : 'none'}" stroke="${dim}" stroke-width="1.5"/>` : '') +
  X.map((x, i) => X.map((y, j) => core && i % 3 && j % 3 ? '' : dot(x, y, hit(i, j))).join('')).join('') + extra);
const axis = d => `<path d="${d}" stroke="${dim}" stroke-width="1.2" stroke-dasharray="2 2" opacity=".6"/>`;

export const SPREADS = [
  ['one', 'One', 'Just where you tap', plan((i, j) => i === 1 && j === 3)],
  ['mirror', 'Mirror', 'And straight across', plan((i, j) => i === 1 && (j === 0 || j === 3), 0, axis('M3 17h28'))],
  ['quad', '4 at a time', 'Mirrored both ways', plan((i, j) => i === 1 && (j === 0 || j === 3) || i === 2 && (j === 0 || j === 3), 0, axis('M3 17h28M17 3v28'))],
  ['oct', '8 at a time', 'All eight ways', plan((i, j) => (i % 3 === 0) !== (j % 3 === 0), 0, axis('M3 17h28M17 3v28M3 3l28 28M31 3 3 31'))],
  ['corners', 'Corners', 'All four corners', plan((i, j) => i % 3 === 0 && j % 3 === 0)],
  ['row', 'Row', 'Every support in line', plan((i, j) => j === 3)],
  ['columns', 'Columns', 'Every support', plan(() => true)],
  ['core', 'Core', 'The box column', plan(() => false, 2)],
  ['all', 'Everything', 'Columns and core', plan(() => true, 2)],
];
const sect = f => wrap([0, 1, 2, 3, 4].map(k => { const y = 27 - k * 5.8, on = f(k); return `<rect x="6" y="${y - 3.6}" width="22" height="3.9" fill="${on ? 'currentColor' : 'none'}" stroke="${dim}" stroke-width="1" ${on ? '' : 'opacity=".45"'}/>`; }).join('') + `<path d="M3 29.5h28" stroke="${dim}" stroke-width="1.8"/>`);
export const FLOORS = [
  ['this', 'This floor', 'Where you tap', sect(k => k === 1)], ['up', 'This and up', 'Everything above too', sect(k => k >= 1)], ['low3', 'Lowest 3', 'Cut its legs', sect(k => k < 3)],
  ['alt', 'Every 2nd', 'Skip a floor', sect(k => k % 2 === 0)], ['all', 'All floors', 'Top to bottom', sect(() => true)],
];
const num = (x, y, n, s = 11) => `<text x="${x}" y="${y}" font-size="${s}" font-weight="800" text-anchor="middle" fill="${dim}">${n}</text>`;
const arrow = d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const box = `<rect x="10" y="4" width="20" height="26" fill="none" stroke="${dim}" stroke-width="1.6"/><path d="M10 10.5h20M10 17h20M10 23.5h20" stroke="${dim}" stroke-width="1" opacity=".5"/>`;
export const PHASERS = [
  ['floorsUp', 'Bottom up', wrap(box + arrow('M5 29V6M2 9.5 5 6l3 3.5'))], ['floorsDown', 'Top down', wrap(box + arrow('M5 5v23M2 24.5 5 28l3-3.5'))],
  ['left', 'Side to side', wrap(shell + arrow('M8 17h18M21.5 12.5 26 17l-4.5 4.5'))], ['front', 'Front to back', wrap(shell + arrow('M17 26V8M12.5 12.5 17 8l4.5 4.5'))],
  ['inout', 'Inside out', wrap(shell + `<circle cx="17" cy="17" r="2.5" fill="currentColor"/>` + arrow('M12 12 7.5 7.5M22 12l4.5-4.5M12 22l-4.5 4.5M22 22l4.5 4.5'))], ['outin', 'Outside in', wrap(shell + arrow('M7 7l6 6M8.5 13H13V8.5M27 7l-6 6M25.5 13H21V8.5M7 27l6-6M8.5 21H13v4.5M27 27l-6-6M25.5 21H21v4.5'))],
];
export const FILLS = [
  ['corners', 'Corners', SPREADS[4][3]], ['columns', 'Columns', SPREADS[6][3]], ['core', 'Core', SPREADS[7][3]], ['all', 'Everything', SPREADS[8][3]],
];
export const find = (l, id) => l.find(x => x[0] === id) || l[0];
