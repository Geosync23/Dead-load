// Small elevation drawings for the building switcher, all on one ground line so the row of cards reads as a street.
// The caller picks k (px per metre); the switcher enlarges the low ones a little, or they would vanish beside the towers.
const INK = '#16181a', GLASS = '#4f7f86', LIT = '#f3cf86';
const r = (x, y, w, h, f, o = '') => `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${f}" ${o}/>`;

const truss = (x, y, w, h, n, c) => `<path d="M${x} ${y + 1}h${w}M${x} ${y + h}h${w}${Array.from({ length: n }, (_, i) => `M${x + w * i / n} ${y + h}l${w / n / 2} ${1 - h}l${w / n / 2} ${h - 1}`).join('')}" stroke="${c}" stroke-width="1.7" fill="none"/>`;
const FACES = { // half-width metres, facade, accent
  corner: [5, '#b5684a', '#2f5d62'], court: [11, '#e0d2b8', '#d9784a'], stilts: [7, '#d3d8d2', '#3d7a78'],
  exchange: [8, '#c6c1b5', '#2c4a5e'], needle: [4.6, '#dac5ac', '#a8432f'], stack: [6, '#c7b9a6', '#c4452c'],
  twins: [12, '#d9cfbd', '#2f6f73'], garage: [13, '#bdb8ac', '#e0a526'], cooling: [12, '#cfc8ba', '#c4452c'], gate: [14, '#dcd6c8', '#d9a520'], viaduct: [16, '#b9b2a4', '#3d7a78'],
  spire: [6, '#d8dad6', '#2c5f73'], loop: [12, '#d3cfc6', '#c4452c'], logs: [13, '#e4ddcf', '#b8752f'], crooked: [6, '#c98f62', '#33564f'], topheavy: [11, '#cfd3cf', '#d9a520'],
  scales: [9, '#dcd7cb', '#8e3b2a'], xtower: [8, '#46606a', '#8e3b2a'], longarm: [13, '#d6d0c3', '#8e3b2a'], fourlegs: [8, '#d2c8b6', '#8e3b2a'], clearspan: [15, '#d5dad6', '#8e3b2a'],
};
/** returns svg markup for building b; W,H box in px, k = px per metre */
export function elevation(b, W, H, k) {
  k = Math.min(k, (W - 6) / 2 / (FACES[b.id] || [6.5])[0]); // the widest just fit the card
  const [hw, wall, acc] = FACES[b.id] || [6.5, '#d5cdbd', '#3d7a78'], g = H - 9, h = b.height * k, w = hw * 2 * k, x0 = W / 2 - w / 2, top = g - h, n = Math.max(1, b.floors); let s = '';
  const lit = (i, j) => ((i * 7 + j * 13 + b.id.length) % 5 === 0 ? LIT : GLASS);
  const shade = (x, y, ww, hh) => r(x + ww * .74, y, ww * .26, hh, '#16181a', 'opacity=".13"');
  const grid = (x, y, ww, hh, cols, rows, fx = .58, fy = .52) => { let q = ''; const cw = ww / cols, rh = hh / rows; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) q += r(x + (i + (1 - fx) / 2) * cw, y + (j + (1 - fy) / 2) * rh, cw * fx, rh * fy, lit(i, j)); return q; };
  if (b.id === 'stack') { // tapered chimney beside its boiler house
    const cx = W / 2 - 1.8 * k; s += `<path d="M${cx - 2.3 * k} ${g}L${cx - 1.35 * k} ${top}h${2.7 * k}L${cx + 2.3 * k} ${g}z" fill="${wall}"/>`;
    for (const f of [.02, .13]) s += `<path d="M${cx - (1.35 + f * .95) * k} ${top + h * f}h${(2.7 + f * 1.9) * k}l${.06 * k} ${h * .055}h${-(2.82 + f * 1.9) * k}z" fill="${acc}"/>`;
    s += `<path d="M${cx + .5 * k} ${top}h${.85 * k}L${cx + 2.3 * k} ${g}h${-1.3 * k}z" fill="${INK}" opacity=".14"/>`;
    const bx = cx + 1.2 * k, bw = 8 * k, bh = 6.5 * k; s += r(bx, g - bh, bw, bh, '#a9694f') + shade(bx, g - bh, bw, bh) + grid(bx, g - bh * .8, bw, bh * .55, 4, 1, .5, .9) + r(bx - 1, g - bh - 1.5, bw + 2, 2, INK);
  } else if (b.id === 'twins') { // two slim towers and the bridge between them
    const tw = w * .27; for (const q of [0, 1]) { const x = q ? x0 + w - tw : x0; s += r(x, top, tw, h, wall) + grid(x, top + 1, tw, h - 1, 3, n, .6, .55) + shade(x, top, tw, h) + r(x - 1, top - 1.5, tw + 2, 2, INK); }
    const by = top + h * .3; s += r(x0 + tw, by, w - 2 * tw, 4.2 * k, acc) + r(x0 + tw + 1, by + 1.2 * k, w - 2 * tw - 2, 1.6 * k, LIT);
  } else if (b.id === 'garage') { // open decks, cars peeping over the parapets
    const m = Math.max(2, n), fh = h / m; for (let j = 0; j < m; j++) { const y = top + j * fh; s += r(x0, y, w, fh, '#3b3a38') + r(x0, y, w, fh * .42, wall); if (j) s += r(x0, y + fh * .1, w, 1.2, acc); for (let i = 0; i < 6; i++) s += r(x0 + (i + .02) * w / 5.95 - (i === 5 ? 2.5 : 0), y, 2, fh, '#9b958a'); if (j < m - 1) for (const c of [(j * 3 + 1) % 5, (j * 2 + 3) % 5]) s += r(x0 + (c + .25) * w / 5, y + fh * .72, w / 9, fh * .28, ['#b5432c', '#3d7a8a', '#e6dfd0'][(j + c) % 3]); } s += shade(x0, top, w, h) + r(x0 + w * .82, top - 3 * k, w * .12, 3 * k, wall);
  } else if (b.id === 'cooling') { // hyperboloid shell on raking legs
    const c = W / 2, R = w / 2, y1 = g - h * .09; s += `<path d="M${c - R} ${y1}C${c - R * .62} ${g - h * .5} ${c - R * .52} ${g - h * .72} ${c - R * .64} ${top}H${c + R * .64}C${c + R * .52} ${g - h * .72} ${c + R * .62} ${g - h * .5} ${c + R} ${y1}z" fill="${wall}"/><path d="M${c + R * .3} ${top}H${c + R * .64}C${c + R * .52} ${g - h * .72} ${c + R * .62} ${g - h * .5} ${c + R} ${y1}H${c + R * .5}C${c + R * .3} ${g - h * .5} ${c + R * .24} ${g - h * .72} ${c + R * .3} ${top}z" fill="${INK}" opacity=".13"/><path d="M${c - R * .63} ${top + 2}H${c + R * .63}" stroke="${acc}" stroke-width="3"/>`;
    s += `<path d="${Array.from({ length: 9 }, (_, i) => { const x = c - R + i * R / 4.5; return `M${x} ${y1}l${R / 9} ${g - y1}l${R / 9} ${y1 - g}`; }).join('')}" stroke="#8f8c84" stroke-width="1.6" fill="none"/>`;
  } else if (b.id === 'gate') { // hollow square
    const t = w * .22, bh = h * .24; s += r(x0, top, w, bh, wall) + r(x0, top, t, h, wall) + r(x0 + w - t, top, t, h, wall) + grid(x0, top + 1, w, bh - 1, 9, 3, .7, .55) + grid(x0, top + bh, t, h - bh, 2, Math.max(4, n - 3), .7, .55) + grid(x0 + w - t, top + bh, t, h - bh, 2, Math.max(4, n - 3), .7, .55) + r(x0 + t, top + bh - 1.5, w - 2 * t, 2, acc) + shade(x0 + w - t, top + bh, t, h - bh);
  } else if (b.id === 'viaduct') { // road deck on hammerhead piers
    const dh = Math.max(3, 1.6 * k), dy = top + 1.1 * k; s += r(x0 - 4, dy, w + 8, dh, wall) + r(x0 - 4, dy - 1.1 * k, w + 8, 1.2, acc) + r(x0 + w * .3, dy - 1.5 * k, 4.4 * k, 1.5 * k, '#b5432c') + r(x0 + w * .68, dy - 1.4 * k, 4 * k, 1.4 * k, '#3d7a8a');
    for (let i = 0; i < 4; i++) { const x = x0 + w * (.1 + i * .267); s += `<path d="M${x - 1.9 * k} ${dy + dh}h${3.8 * k}l${-1.1 * k} ${2 * k}V${g}h${-1.6 * k}V${dy + dh + 2 * k}z" fill="#9d978a"/>`; }
  } else if (b.id === 'spire') { // three setbacks and a mast
    const c = W / 2, hh = h * .93, t = g - hh; for (const [f, a, z] of [[1, 0, .46], [.78, .46, .8], [.54, .8, 1]]) { const ww = w * f, y = g - hh * z, H2 = hh * (z - a), m = Math.max(2, Math.round(n * (z - a))); s += r(c - ww / 2, y, ww, H2, wall) + grid(c - ww / 2, y + 1, ww, H2 - 1, Math.round(5 * f), m, .56, .6) + r(c - ww * .07, y, ww * .14, H2, acc) + shade(c - ww / 2, y, ww, H2) + r(c - ww / 2 - 1, y - 1.5, ww + 2, 2, INK); }
    s += r(c - .8, top, 1.6, t - top, INK) + r(c - 2.2, t - (t - top) * .4, 4.4, 1.4, acc);
  } else if (b.id === 'loop') { // two leaning towers closed into a ring at foot and top
    const t = w * .27, bh = h * .2, lean = w * .1, L = `M${x0} ${g}L${x0 + lean} ${top}H${x0 + w - lean * .2}L${x0 + w} ${g}z`, hole = `M${x0 + t} ${g - bh * .75}L${x0 + t + lean * .7} ${top + bh * 1.1}H${x0 + w - t}L${x0 + w - t + lean * .1} ${g - bh * .75}z`;
    s += `<path fill-rule="evenodd" d="${L}${hole}" fill="${wall}"/>`; for (let j = 0; j < n; j++) { const v = (j + .5) / n, y = top + v * h - h / n * .27, a = x0 + lean * (1 - v), e = x0 + w - lean * .2 * (1 - v), q = h / n * .5, solid = y < top + bh * .95 || y > g - bh * .8; for (const [p, ww] of solid ? [[a + 2, e - a - 4]] : [[a + 2, t - 5], [e - t + 3, t - 5]]) s += r(p, y, ww, q, lit(j, p | 0)); }
    s += `<path d="M${x0 + t} ${g - bh * .75}L${x0 + t + lean * .7} ${top + bh * 1.1}H${x0 + w - t}" fill="none" stroke="${acc}" stroke-width="1.8"/><path d="M${x0 + lean} ${top}H${x0 + w - lean * .2}" stroke="${INK}" stroke-width="2"/>`;
  } else if (b.id === 'logs') { // long bars laid crosswise: sides and ends in turn
    const m = Math.max(3, Math.round(n / 2)), bh = h / m; for (let j = 0; j < m; j++) { const y = g - (j + 1) * bh; if (j % 2) for (const q of [.1, .64]) s += r(x0 + w * q, y, w * .26, bh - .8, acc) + grid(x0 + w * q, y, w * .26, bh - 1, 2, 2, .62, .6); else { const o = (j % 4 ? 1 : -1) * w * .03; s += r(x0 + o, y, w, bh - .8, wall) + grid(x0 + o, y, w, bh - 1, 11, 2, .7, .55) + shade(x0 + o, y, w, bh - .8); } s += r(x0, y + bh - 1, w, 1, INK, 'opacity=".45"'); }
  } else if (b.id === 'crooked') { // leaning, and it knows it
    const mw = w * .8, a = 6; s += `<g transform="rotate(${a} ${W / 2 + mw / 2} ${g})">` + r(W / 2 - mw / 2, top + h * .02, mw, h * .98, wall) + grid(W / 2 - mw / 2, top + h * .03, mw, h * .95, 4, n, .42, .5) + shade(W / 2 - mw / 2, top + h * .02, mw, h * .98) + r(W / 2 - mw / 2 - 2, top + h * .02 - 2, mw + 4, 2.6, INK) + r(W / 2 - mw * .1, top - h * .03, mw * .3, h * .05, acc) + '</g>' + r(0, g, W, 9, '#f4f1ea');
    s += `<path d="M${W / 2 + mw * .5 + h * .16} ${g}L${W / 2 + mw * .5 + h * .045} ${g - h * .42}" stroke="${acc}" stroke-width="2.4"/>`;
  } else if (b.id === 'topheavy') { // a pyramid standing on its point, more or less
    const m = Math.max(3, Math.min(6, Math.round(n / 2))), bh = h / m; for (let j = 0; j < m; j++) { const f = .3 + .7 * (j / (m - 1)), ww = w * f, x = W / 2 - ww / 2, y = g - (j + 1) * bh; s += r(x, y, ww, bh, wall) + grid(x, y, ww, bh, Math.max(3, Math.round(10 * f)), Math.max(1, Math.round(n / m)), .7, .52) + shade(x, y, ww, bh) + r(x, y + bh - 1.4, ww, 1.4, acc); }
  } else if (b.id === 'scales') { // floors hung from a truss on four legs
    const lw = w * .07, th = h * .11, bh = h * .76, y = top + th; s += r(x0 + w * .13, y + 2, w * .74, bh, wall) + grid(x0 + w * .13, y + 3, w * .74, bh - 2, 7, n, .66, .56) + shade(x0 + w * .13, y + 2, w * .74, bh); for (const q of [.13, .5, .87]) s += r(x0 + w * q - .8, y, 1.6, bh, acc);
    s += r(x0, top, lw, h, acc) + r(x0 + w - lw, top, lw, h, acc) + truss(x0, top, w, th, 7, acc);
  } else if (b.id === 'xtower') { // glass tube, crosses all the way up
    s += r(x0, top, w, h, wall) + grid(x0, top + 1, w, h - 1, 6, n, .8, .5) + shade(x0, top, w, h); const m = 5; for (let j = 0; j < m; j++) { const y = top + h * j / m, e = h / m; s += `<path d="M${x0} ${y}l${w} ${e}M${x0 + w} ${y}l${-w} ${e}M${x0} ${y}h${w}" stroke="${acc}" stroke-width="2" fill="none"/>`; } s += r(x0 - 1, top, 2.4, h, acc) + r(x0 + w - 1.4, top, 2.4, h, acc);
  } else if (b.id === 'longarm') { // offices over nothing, held back by stays
    const bw = w * .3, bx = x0 + w - bw, ay = top + h * .44, ah = h * .3; s += r(bx, top, bw, h, wall) + grid(bx, top + h * .1, bw, h * .84, 2, 9, .34, .45) + shade(bx, top, bw, h) + r(x0, ay, w - bw, ah, wall) + grid(x0, ay, w - bw, ah, 8, n, .78, .56) + r(x0, ay + ah - 1, w - bw, 2, acc); for (const q of [0, .22, .44]) s += `<path d="M${bx + 2} ${top + 2}L${x0 + w * q + 2} ${ay}" stroke="${acc}" stroke-width="1.8"/>`;
  } else if (b.id === 'fourlegs') { // a tower on a table whose legs are not at the corners
    const lh = h * .2, bh = h - lh; s += r(x0, top, w, bh, wall) + grid(x0, top + 1, w, bh - 3, 6, n, .56, .52) + shade(x0, top, w, bh) + r(x0 - 1, top + bh - 3, w + 2, 4, acc) + r(W / 2 - w * .07, g - lh, w * .14, lh, acc) + `<path d="M${W / 2} ${g - lh * .35}L${x0 + 2} ${top + bh}M${W / 2} ${g - lh * .35}L${x0 + w - 2} ${top + bh}" stroke="${acc}" stroke-width="2.2"/>` + r(x0 + w * .02, g - lh, 1.8, lh, '#7a4a3c') + r(x0 + w * .98 - 1.8, g - lh, 1.8, lh, '#7a4a3c');
  } else if (b.id === 'clearspan') { // hall without a column, trusses on the roof
    const th = h * .24, y = top + th; s += r(x0, y, w, h - th, wall) + r(x0 + w * .05, y + h * .1, w * .9, h * .5, GLASS) + r(x0 + w * .36, y + 2, w * .28, h * .3, LIT) + r(x0 + w * .36, y + 2 + h * .3, w * .28, 1.6, INK); for (let i = 1; i < 9; i++) s += r(x0 + w * (.05 + i * .1), y + h * .1, 1, h * .5, wall); s += r(x0, y - 1, w, 2.4, acc) + truss(x0, top, w, th, 10, acc) + r(x0, top, 2.6, h, acc) + r(x0 + w - 2.6, top, 2.6, h, acc);
  } else if (b.id === 'stilts') {
    const leg = h * .2, bh = h - leg; for (let i = 0; i < 4; i++) s += r(x0 + w * (.09 + i * .255), g - leg, .85 * k, leg, '#8f8c84');
    s += r(x0, top, w, bh, wall) + grid(x0, top + 1, w, bh - 1, 5, 5) + shade(x0, top, w, bh); for (let j = 1; j < 5; j++) s += r(x0, top + bh * j / 5 - .5, w, 1, INK, 'opacity=".25"'); s += r(x0 - 1.5, top + bh - 2, w + 3, 2.5, acc);
  } else if (b.id === 'exchange') {
    s += r(x0, top, w, h, wall) + grid(x0, top, w, h, 7, n, .84, .7) + r(x0 + w * .42, top - 4, w * .24, h + 4, acc) + shade(x0, top, w, h);
  } else if (b.id === 'needle') {
    s += r(x0, top, w, h, wall) + grid(x0 + w * .04, top + 2, w * .92, h * .955, 4, n, .56, .55) + r(x0 + w * .44, top, w * .12, h, acc) + shade(x0, top, w, h) + r(x0 + w * .3, top - 3.5, w * .4, 3.5, '#8f8c84');
  } else {
    const shop = b.id === 'corner', gh = h / n; s += r(x0, top, w, h, wall) + grid(x0, top, w, h - gh * (shop ? 1 : 0), b.id === 'court' ? 9 : shop ? 4 : 5, n - (shop ? 1 : 0), b.id === 'court' ? .6 : .36, .52);
    if (shop) s += r(x0 + w * .07, g - gh * .66, w * .3, gh * .55, LIT) + r(x0 + w * .63, g - gh * .66, w * .3, gh * .55, GLASS) + r(x0 + w * .44, g - gh * .7, w * .12, gh * .7, acc) + r(x0 + w * .04, g - gh * .82, w * .92, 2, acc);
    else for (let j = 1; j < n; j++) s += r(x0, top + h * j / n - .5, w, 1.2, acc);
    s += shade(x0, top, w, h);
  }
  if (!['stack', 'twins', 'cooling', 'viaduct', 'spire', 'loop', 'crooked', 'scales', 'longarm', 'clearspan'].includes(b.id)) s += r(x0 - 1, top - 1.5, w + 2, 2, INK);
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${s}${r(0, g, W, 1.5, INK)}<g stroke="${INK}" stroke-width="1" opacity=".45">${Array.from({ length: Math.ceil(W / 7) }, (_, i) => `<path d="M${i * 7 + 5} ${g + 2}l-4 5"/>`).join('')}</g></svg>`;
}
