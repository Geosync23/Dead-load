// Title and loading screen. The two words sit on the roof of a cut-away building as its dead
// load; while the game loads, that weight is traced down through the columns to the street.
import { ramp } from './ramp.js';
import { rng } from '../fx/atlas.js';

const root = document.getElementById('title');
let pct = 0, shown = 0, label = 'Setting out the site', ready = false, leaving = false, started = false, cb = null, cols = [], raf = 0, W = 0, H = 0;

root.innerHTML = `<div class="t-art"></div>
  <div class="t-foot"><p class="t-line">Take the building down. Mind what the weight does next.</p>
  <div class="t-action"><button class="t-start" type="button" disabled><i class="t-fill"></i><span class="t-label">Loading</span><span class="t-pct tn">0%</span></button></div>
  <p class="t-status" role="status"></p></div>`;
const art = root.querySelector('.t-art'), btn = root.querySelector('.t-start'), fill = root.querySelector('.t-fill'), lab = root.querySelector('.t-label'), pc = root.querySelector('.t-pct'), stat = root.querySelector('.t-status'), foot = root.querySelector('.t-foot');

function draw() {
  W = root.clientWidth; H = root.clientHeight; if (!W || !H) return;
  const land = W > H * 1.15, ground = H - foot.offsetHeight, bw = land ? Math.min(W * .56, ground * 1.55, 860) : Math.min(W * .84, 520, ground * .62);
  const x0 = land ? (W - bw) / 2 - W * .04 : (W - bw) / 2, x1 = x0 + bw, NS = 'xmlns="http://www.w3.org/2000/svg"', rand = rng(12);
  art.innerHTML = `<svg ${NS} width="${W}" height="${H}"><text class="t-word" font-size="100" x="0" y="0">${land ? 'DEAD LOAD' : 'DEAD'}</text></svg>`;
  const w100 = art.querySelector('text').getComputedTextLength() || 200;
  const fs = Math.min(100 * bw / w100, land ? ground * .5 : ground * .27), cap = fs * .8, lh = cap * 1.06, tw = w100 * fs / 100;
  const lines = land ? 1 : 2, wordsH = cap + lh * (lines - 1), bodyMin = land ? .44 : .46;
  const roof = Math.max(wordsH + (land ? 26 : Math.max(34, H * .05)), ground * (1 - bodyMin)), bh = ground - roof;
  const floors = Math.max(3, Math.min(6, Math.round(bh / (land ? 40 : 62)))), fh = bh / floors, bays = land ? 7 : 5, slab = Math.max(5, fh * .11), cw = Math.max(9, bw * .028);
  let s = '';
  // sky, sun and hazy city in three planes
  s += `<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9c5cc"/><stop offset=".42" stop-color="#ecd9b8"/><stop offset=".8" stop-color="#f4b27c"/><stop offset="1" stop-color="#ee9560"/></linearGradient>
  <radialGradient id="ts"><stop offset="0" stop-color="#fff6dc"/><stop offset=".16" stop-color="#ffe9b4"/><stop offset=".5" stop-color="#ffd38a" stop-opacity=".45"/><stop offset="1" stop-color="#ffc070" stop-opacity="0"/></radialGradient>
  <linearGradient id="tw" x1="0" x2="1"><stop offset="0" stop-color="#efe3cd"/><stop offset="1" stop-color="#d7bf9f"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#tg)"/>`;
  const sx = land ? W * .15 : W * .1, sy = ground - bh * .62, sr = Math.max(W, H) * .42; s += `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="url(#ts)"/>`;
  [['#dba98a', .62, .7], ['#bf8a78', .4, .6], ['#8c6b68', .24, .45]].forEach(([c, hh, wd], l) => { let x = -10, d = `M-10 ${ground}`; while (x < W + 20) { const bw2 = (26 + rand() * 46) * (1 + l * .25), t = ground - bh * hh * (.45 + rand() * .75); d += `L${x} ${t}L${x + bw2 * wd} ${t}` + (rand() < .3 ? `l0 ${-8 - rand() * 14}l3 0l0 ${bh * .06 + 10}` : ''); d += `L${x + bw2} ${t + rand() * 8}`; x += bw2; } s += `<path d="${d}L${W + 20} ${ground}z" fill="${c}"/>`; });
  // crawler crane with the ball drawn back, right of the building
  const cx = x1 + (W - x1) * (land ? .56 : .5) + (land ? 0 : 6), jib = land ? -Math.min(110, bw * .16) : -Math.min(50, bw * .13), top = land ? ground * .13 : roof - fh * .55, by = roof + bh * (land ? .5 : .43), ballR = land ? 19 : 14;
  if (land) s += `<g stroke="#2b2625" fill="none" stroke-width="3" class="t-crane"><path d="M${cx} ${ground - 14}L${cx + jib} ${top}M${cx + 9} ${ground - 14}L${cx + jib + 4} ${top}"/><path stroke-width="1.5" d="${Array.from({ length: 13 }, (_, i) => { const t = i / 13, u = (i + 1) / 13, a = i & 1; return `M${cx + (a ? 9 : 0) + (jib + (a ? -5 : 0)) * t} ${ground - 14 + (top - ground + 14) * t}L${cx + (a ? 0 : 9) + (jib + (a ? 0 : -5)) * u} ${ground - 14 + (top - ground + 14) * u}`; }).join('')}"/></g>
  <path d="M${cx - 15} ${ground - 24}h38v18h-38zM${cx - 20} ${ground - 8}h48v8h-48z" fill="#2b2625"/>
  <g class="t-swing" style="transform-origin:${cx + jib}px ${top}px"><path d="M${cx + jib} ${top}V${by}" stroke="#2b2625" stroke-width="2"/><circle cx="${cx + jib}" cy="${by + ballR - 2}" r="${ballR}" fill="#2b2625"/><path d="M${cx + jib - ballR * .62} ${by + ballR - 4}a${ballR * .66} ${ballR * .66} 0 0 1 ${ballR * .5} ${-ballR * .55}" stroke="#f2b07a" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>`;
  // the building, cut open: floors are groups so they can pancake on Start
  cols = [];
  const floorSvg = [];
  for (let f = 0; f < floors; f++) {
    const y = roof + f * fh, yb = y + fh, bay = bw / bays; let g = `<rect x="${x0}" y="${y}" width="${bw}" height="${fh + .5}" fill="url(#tw)"/>`;
    for (let b = 0; b < bays; b++) { // rooms: window, shade, furniture
      const bx = x0 + b * bay, lit = rand() < .3; g += `<rect x="${bx + bay * .27}" y="${y + slab + fh * .17}" width="${bay * .5}" height="${fh * .4}" fill="${lit ? '#ffdf9a' : '#8fb0ae'}"/><path d="M${bx + bay * .52} ${y + slab + fh * .17}v${fh * .4}" stroke="#4a4642" stroke-width="1.5"/><rect x="${bx}" y="${y + slab}" width="${bay}" height="${fh * .07}" fill="#5b4a40" opacity=".22"/>`;
      const t = rand(), fy = yb, u = fh * .1; if (f < floors - 1) { if (t < .3) g += `<path d="M${bx + bay * .3} ${fy}v${-u * 2.6}h${u}v${u * 1.1}h${bay * .3}v${-u * 1.1}h${u}v${u * 2.6}z" fill="#6d4a42"/>`; else if (t < .5) g += `<path d="M${bx + bay * .3} ${fy}v${-u * 2.2}h${bay * .42}v${u * 2.2}h-2v${-u * 1.7}h${-bay * .42 + 4}v${u * 1.7}z" fill="#54483f"/>`; else if (t < .66) g += `<path d="M${bx + bay * .3} ${fy}v${-u * 1.5}h${u * 1.5}v${u * 1.5}z" fill="#54483f"/><circle cx="${bx + bay * .3 + u * .75}" cy="${fy - u * 2.5}" r="${u * 1.3}" fill="#5f7a55"/>`; }
    }
    for (let c = 0; c <= bays; c++) {
      const px = x0 + cw / 2 + c * (bw - cw) / bays, inner = 1 - Math.abs(c / bays * 2 - 1) ** 3, u = .1 + .82 * ((f + 1) / floors) * (.62 + .38 * inner), weak = f === floors - 1 && c === (land ? 2 : 1);
      if (weak) { // buckled at mid height: two halves kicked sideways, bars bowed out of the gap, grit on the floor
        const h = fh - slab, t = y + slab, k = cw * .5, hi = `M${px - cw / 2} ${t}h${cw}L${px + cw / 2 + k} ${t + h * .4}l${-cw * .45} ${-cw * .25}l${-cw * .55} ${cw * .5}z`, lo = `M${px - cw / 2} ${yb}h${cw}L${px + cw / 2 + k * .9} ${t + h * .62}l${-cw * .5} ${-cw * .35}l${-cw * .5} ${cw * .3}z`;
        g += `<path d="M${px + k * .75} ${t + h * .36}q${cw * .9} ${h * .15} ${-cw * .1} ${h * .3}M${px + k * 1.35} ${t + h * .36}q${cw * .9} ${h * .15} 0 ${h * .3}" stroke="#4a2a22" stroke-width="2" fill="none"/>` + [hi, lo].map(d => `<path class="t-col t-weak" data-u=".9" data-f="${f}" d="${d}" fill="#b7ab9a"/>`).join('') +
          `<path d="M${px + cw} ${yb}l4 -5 5 2 3 3zM${px + cw + 15} ${yb}l3 -3 3 3zM${px - cw * 1.3} ${yb}l3 -4 4 4z" fill="#8d8173"/>`;
      }
      else g += `<rect class="t-col" data-u="${u}" data-f="${f}" x="${px - cw / 2}" y="${y + slab}" width="${cw}" height="${fh - slab + .5}" fill="#b7ab9a"/>`;
    }
    g += `<rect x="${x0 - (f ? 0 : 7)}" y="${y - (f ? 0 : 3)}" width="${bw + (f ? 0 : 14)}" height="${slab + (f ? 0 : 3)}" fill="#16181a"/>`;
    floorSvg.push(`<g class="t-floor" style="--i:${floors - 1 - f};--d:${(bh - (f * fh) - (floors - f) * slab * 1.4).toFixed(0)}px">${g}</g>`);
  }
  s += floorSvg.reverse().join('');
  const tx = x0 + (bw - tw) / 2, y1 = roof - 3; // baseline = roof slab: the letters stand on the building
  s += `<g class="t-words" style="--i:${floors};--d:${(bh * .8).toFixed(0)}px">` + (land ? `<text class="t-word" font-size="${fs}" x="${tx}" y="${y1}">DEAD LOAD</text>` :
    `<text class="t-word" font-size="${fs}" x="${tx}" y="${y1 - lh}" textLength="${tw}" lengthAdjust="spacingAndGlyphs">DEAD</text><text class="t-word" font-size="${fs}" x="${tx}" y="${y1}" textLength="${tw}" lengthAdjust="spacingAndGlyphs">LOAD</text>`) + '</g>';
  s += `<rect x="0" y="${ground - 1}" width="${W}" height="${H - ground + 2}" fill="#16181a"/><rect x="0" y="${ground - 1}" width="${W}" height="4" fill="#f4f1ea" opacity=".9"/>`;
  art.innerHTML = `<svg ${NS} width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-label="Dead Load" role="img">${s}</svg>`;
  art.dataset.floors = floors; cols = [...art.querySelectorAll('.t-col')].map(e => ({ e, f: +e.dataset.f, u: +e.dataset.u, on: false, n: floors })); paint();
}
function paint() {
  for (const c of cols) { const on = shown * (c.n + .15) > c.f + .25; if (on !== c.on) { c.on = on; c.e.style.fill = on ? ramp(c.u) : ''; } }
  fill.style.transform = `scaleX(${shown})`; pc.textContent = Math.round(shown * 100) + '%';
}
function tick() {
  const goal = ready ? 1 : Math.min(.97, pct); shown += (goal - shown) * .14; if (goal - shown < .004) shown = goal; paint();
  if (ready && shown >= 1) { if (btn.disabled) { btn.disabled = false; btn.classList.add('go'); lab.textContent = 'Start'; pc.textContent = ''; stat.textContent = 'Best with sound on'; } raf = 0; return; }
  raf = Math.abs(goal - shown) > .001 || ready ? requestAnimationFrame(tick) : 0;
}
const kick = () => { if (!raf && !leaving) raf = requestAnimationFrame(tick); };
const ro = new ResizeObserver(draw); ro.observe(root); document.fonts && document.fonts.ready.then(draw); document.fonts && document.fonts.load && document.fonts.load('900 100px "Big Shoulders Display"').then(draw, () => {});
btn.addEventListener('click', () => {
  if (leaving || !ready) return; leaving = started = true; cb && cb(); root.classList.add('leave'); ro.disconnect();
  setTimeout(() => root.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 260 : 1150);
});

export const title = {
  get active() { return !started; },
  progress(p, text) { if (started) return; pct = Math.max(pct, p || 0); if (text) label = text; stat.textContent = label; kick(); },
  ready() { if (!ready) { ready = true; kick(); } },
  onStart(f) { cb = f; },
};
stat.textContent = label;
