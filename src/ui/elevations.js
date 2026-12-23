// Small elevation drawings for the building switcher. All share one scale (px per metre) and one
// ground line, so the row of cards reads as a street and the heights compare honestly.
const INK = '#16181a', GLASS = '#4f7f86', LIT = '#f3cf86';
const r = (x, y, w, h, f, o = '') => `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${f}" ${o}/>`;

const FACES = { // half-width metres, facade, accent
  corner: [5, '#b5684a', '#2f5d62'], court: [11, '#e0d2b8', '#d9784a'], stilts: [7, '#d3d8d2', '#3d7a78'],
  exchange: [8, '#c6c1b5', '#2c4a5e'], needle: [4.6, '#dac5ac', '#a8432f'], stack: [6, '#c7b9a6', '#c4452c'],
  twins: [12, '#d9cfbd', '#2f6f73'], garage: [13, '#bdb8ac', '#e0a526'], cooling: [12, '#cfc8ba', '#c4452c'], gate: [14, '#dcd6c8', '#d9a520'], viaduct: [16, '#b9b2a4', '#3d7a78'],
};
/** returns svg markup for building b; W,H box in px, k = px per metre */
export function elevation(b, W, H, k) {
  const [hw, wall, acc] = FACES[b.id] || [6.5, '#d5cdbd', '#3d7a78'], g = H - 9, h = b.height * k, w = hw * 2 * k, x0 = W / 2 - w / 2, top = g - h, n = Math.max(1, b.floors); let s = '';
  const lit = (i, j) => ((i * 7 + j * 13 + b.id.length) % 5 === 0 ? LIT : GLASS);
  const shade = (x, y, ww, hh) => r(x + ww * .74, y, ww * .26, hh, '#16181a', 'opacity=".13"');
  const grid = (x, y, ww, hh, cols, rows, fx = .58, fy = .52) => { let q = ''; const cw = ww / cols, rh = hh / rows; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) q += r(x + (i + (1 - fx) / 2) * cw, y + (j + (1 - fy) / 2) * rh, cw * fx, rh * fy, lit(i, j)); return q; };
  if (b.id === 'stack') { // tapered chimney beside its boiler house
    const cx = W / 2 - 1.8 * k; s += `<path d="M${cx - 2.300 * k} ${g}L${cx - 1.350 * k} ${top}h${2.700 * k}L${cx + 2.300 * k} ${g}z" fill="${wall}"/>`;
    for (const f of [.02, .13]) s += `<path d="M${cx - (1.35 + f * .95) * k} ${top + h * f}h${(2.7 + f * 1.9) * k}l${.06 * k} ${h * .055}h${-(2.82 + f * 1.9) * k}z" fill="${acc}"/>`;
    s += `<path d="M${cx + .5 * k} ${top}h${.85 * k}L${cx + 2.3 * k} ${g}h${-1.300 * k}z" fill="${INK}" opacity=".14"/>`;
    const bx = cx + 1.2 * k, bw = 8 * k, bh = 6.5 * k; s += r(bx, g - bh, bw, bh, '#a9694f') + shade(bx, g - bh, bw, bh) + grid(bx, g - bh * .8, bw, bh * .55, 4, 1, .5, .9) + r(bx - 1, g - bh - 1.500, bw + 2, 2, INK);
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
  } else if (b.id === 'stilts') {
    const leg = h * .2, bh = h - leg; for (let i = 0; i < 4; i++) s += r(x0 + w * (.09 + i * .255), g - leg, .85 * k, leg, '#8f8c84');
    s += r(x0, top, w, bh, wall) + grid(x0, top + 1, w, bh - 1, 5, 5) + shade(x0, top, w, bh); for (let j = 1; j < 5; j++) s += r(x0, top + bh * j / 5 - .5, w, 1, INK, 'opacity=".25"'); s += r(x0 - 1.500, top + bh - 2, w + 3, 2.500, acc);
  } else if (b.id === 'exchange') {
    s += r(x0, top, w, h, wall) + grid(x0, top, w, h, 7, n, .84, .7) + r(x0 + w * .42, top - 4, w * .24, h + 4, acc) + shade(x0, top, w, h);
  } else if (b.id === 'needle') {
    s += r(x0, top, w, h, wall) + grid(x0 + w * .04, top + 2, w * .92, h * .955, 4, n, .56, .55) + r(x0 + w * .44, top, w * .12, h, acc) + shade(x0, top, w, h) + r(x0 + w * .3, top - 3.500, w * .4, 3.500, '#8f8c84');
  } else {
    const shop = b.id === 'corner', gh = h / n; s += r(x0, top, w, h, wall) + grid(x0, top, w, h - gh * (shop ? 1 : 0), b.id === 'court' ? 9 : shop ? 4 : 5, n - (shop ? 1 : 0), b.id === 'court' ? .6 : .36, .52);
    if (shop) s += r(x0 + w * .07, g - gh * .66, w * .3, gh * .55, LIT) + r(x0 + w * .63, g - gh * .66, w * .3, gh * .55, GLASS) + r(x0 + w * .44, g - gh * .7, w * .12, gh * .7, acc) + r(x0 + w * .04, g - gh * .82, w * .92, 2, acc);
    else for (let j = 1; j < n; j++) s += r(x0, top + h * j / n - .5, w, 1.200, acc);
    s += shade(x0, top, w, h);
  }
  if (!['stack', 'twins', 'cooling', 'viaduct'].includes(b.id)) s += r(x0 - 1, top - 1.500, w + 2, 2, INK);
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${s}${r(0, g, W, 1.500, INK)}<g stroke="${INK}" stroke-width="1" opacity=".45">${Array.from({ length: Math.ceil(W / 7) }, (_, i) => `<path d="M${i * 7 + 5} ${g + 2}l-4 5"/>`).join('')}</g></svg>`;
}
