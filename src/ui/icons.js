// Hand-drawn tool and control icons. `currentColor` is the ink, var(--hot) the accent, var(--ico-bg) the paper showing through.
const svg = (box, body, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 ${box} ${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const L = (d, w = 3, x = '') => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const F = (d, x = '') => `<path d="${d}" fill="currentColor" ${x}/>`;
const P = (d, x = '') => `<path d="${d}" fill="var(--ico-bg)" ${x}/>`;
const H = (d, x = '') => `<path d="${d}" fill="var(--hot)" ${x}/>`;

export const TOOL_ICONS = {
  // an isometric block with an orbit arrow running round it
  look: svg(48,
    F('M24 9 35 15v13L24 34 13 28V15z') + P('M24 11.4 32.6 16 24 20.7 15.4 16z') + P('M25 22.4l8.2-4.5v9L25 31.4z', 'opacity=".45"') +
    L('M10.5 25.5C6.5 27.5 4.6 30 5.6 32.6 7.6 38 19 40.6 29 38.4', 3) + L('M37.5 25.5c4.4 2 6.4 4.8 5 7.6-.6 1.2-1.7 2.2-3.2 3.1', 3) + F('M27.2 33.2 36 37.4 28.6 43.2z')),
  hammer: svg(48,
    `<g transform="rotate(42 24 24)">` + F('M21.6 17h4.8v26a2.4 2.4 0 0 1-4.8 0z') + F('M10 5.5h28a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H10A1.5 1.5 0 0 1 8.5 17V7A1.5 1.5 0 0 1 10 5.5z') +
    P('M13.2 5.5h1.7v13h-1.7zM33.1 5.5h1.7v13h-1.7z') + P('M17 8h14v1.8H17z', 'opacity=".5"') + P('M21.6 33h4.8v1.5h-4.8zM21.6 36.5h4.8v1.5h-4.8z') + '</g>' +
    L('M8.5 30.5 5 33M12 36l-2.5 4.5M5.5 24 2.8 24.2', 2.6)),
  c4: svg(48,
    F('M5 19.5h34a2 2 0 0 1 2 2V39a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V21.5a2 2 0 0 1 2-2z') + P('M11 19.5h3.4V41H11zM29.6 19.5H33V41h-3.4z') +
    P('M17 25h10v8H17z') + H('M19 27h6v4h-6z') + L('M22 19.5c0-7 3-10.5 8.5-10.5S38 5.5 41 5.5', 2.6) + H('M41.5 1.5l1.2 2.7 2.9-.8-1.3 2.7 2.4 1.7-2.9.7.1 3-2.4-1.9-2.3 1.9v-3l-2.9-.6 2.3-1.8-1.4-2.7 3 .7z')),
  ball: svg(48,
    L('M24 2.5v3', 3) + `<g fill="none" stroke="currentColor" stroke-width="2.5"><ellipse cx="24" cy="9" rx="2.7" ry="4"/><path d="M24 12.5v4.5"/></g>` + F('M20.5 15.5h7v5h-7z') +
    `<circle cx="24" cy="31.5" r="13.5" fill="currentColor"/>` + P('M15 29.5c.8-4.2 3.7-7 7.6-7.7.9-.1 1.1 1 .3 1.3-3 1.1-5 3.2-6 6.7-.3 1-2 .8-1.9-.3z') + L('M5.5 24.5C4 29 4 34 5.5 38.5M42.5 24.5c1.5 4.5 1.5 9.5 0 14', 2.4, 'opacity=".55"')),
  cannon: svg(48,
    `<g transform="rotate(-27 18 28)">` + F('M5.5 28a7.5 7.5 0 0 1 7.5-7.5L36 22v-2h4.5v16H36v-2l-23 1.5A7.5 7.5 0 0 1 5.5 28z') + F('M2 26h5v4H2z') + P('M15 20.4l2-.1v15.4l-2-.1zM29 21.4l1.8.1v13l-1.8.1z') + '</g>' +
    `<circle cx="19" cy="35" r="9" fill="currentColor" stroke="var(--ico-bg)" stroke-width="2"/><g stroke="var(--ico-bg)" stroke-width="1.6" fill="none"><circle cx="19" cy="35" r="5.8"/><path d="M19 29.2v11.6M13.2 35h11.6"/></g>` +
    H('M41 2.5l1.6 3.9 4-1.3-1.9 3.7L48 11l-4.1.8.3 4.2-3.2-2.7'.replace('L48 11', 'L47.5 11') + 'z')),
  // a column sheared by a hot line
  cut: svg(48,
    F('M15 3h18v3.5h-3V19L18 26.5V6.5h-3z') + F('M18 32.5 30 25v16.5h3V45H15v-3.5h3z') + `<path d="M4 38 44 13" stroke="var(--hot)" stroke-width="3.2" stroke-linecap="round"/>` + H('M41 6.5l1.3 3 3.2-.8-1.7 2.9 2.7 1.9-3.3.6v3.3L41 15l-2.5 2 .3-3.2-3.2-.8 2.8-1.7-1.5-2.9 3 1z')),
};
// v2 tools
Object.assign(TOOL_ICONS, {
  // oxygen lance: long pipe, molten end, slag
  lance: svg(48, `<g transform="rotate(-45 24 24)">` + F('M-3 21.5h7v5h-7zM4 18.5h9v11H4zM13 22h20v4H13z') + P('M6.5 18.5h1.6v11H6.5z') + '</g>' + H('M34 5.5l2.2 5 5.3-2.2-2.4 5 5.2 2.2-5.2 2 2 5.2-5-2.3-2.3 5-1.9-5.2-5 1.9 2.3-4.8-4.7-2.3 5-1.8-1.9-5 4.7 2.2z') + L('M38 28.5v4M33 30.5v3M42.5 27.5v2.5', 2.8, 'style="stroke:var(--hot)"')),
  // winch drum paying out to a hook
  winch: svg(48, F('M4 38h24v4H4zM7 27l4-3 5 14h-6z') + `<circle cx="15" cy="26" r="11" fill="currentColor"/>` + `<g fill="none" stroke="var(--ico-bg)" stroke-width="1.8"><circle cx="15" cy="26" r="6.8"/><circle cx="15" cy="26" r="2.2"/></g>` + L('M15 15.2 37 9', 2.6) + F('M35 5.5h6V13h-6z') + L('M38 13v5.5c5 .6 6.8 7.3 2.6 9.3-3.7 1.8-7-1-6-4.3', 3.2)),
  // ballast block on its lifting eye
  drop: svg(48, L('M24 3v5', 3) + `<circle cx="24" cy="11" r="3.6" fill="none" stroke="currentColor" stroke-width="2.6"/>` + F('M9 15.5h30a1.5 1.5 0 0 1 1.5 1.5v17a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 34V17A1.5 1.5 0 0 1 9 15.5z') + H('M12 28h5l-4 4.5H9.5V31zM22 28h5l-4 4.5h-5zM32 28h5l-4 4.5h-5z') + P('M11 19h26v1.6H11z', 'opacity=".5"') + L('M12 40v3.5M24 40v5M36 40v3.5', 2.8)),
  // an oversized bucket tipping out a wave
  wave: svg(48, `<g transform="translate(4 -1) rotate(-108 28 15)">` + F('M16 6h24l-3.5 21h-17z') + F('M14.5 3h27v4.8h-27z') + H('M18.2 13.5h19.6l-.6 3.6H18.8z') + '</g>' + F('M18 13c-9 1-14 12-14 30h40v-4.5c-4 0-5-1.5-8-1.5s-5 2-9 2c-6 0-9-4-8-10 .5-4 1-6 1-8z') + L('M9 40.5c3.5-2.2 6-2.2 9.5 0s7 1.8 10.5 0 5.5-1.6 10 0', 1.8, 'style="stroke:var(--ico-bg)"')),
  // a trace of shaking ground under a block of flats
  quake: svg(48, F('M14 4h20v24H14z', 'transform="rotate(5 24 28)"') + `<g transform="rotate(5 24 28)" fill="var(--ico-bg)"><path d="M17.5 8h4.5v4h-4.5zM26 8h4.5v4H26zM17.5 15h4.5v4h-4.5zM26 15h4.5v4H26z"/></g>` + L('M3 36h8l3.5-6 5 13 5-15 4.5 12 3-4h13', 3, 'style="stroke:var(--hot)"')),
});
export const ICONS = {
  search: svg(24, `<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="3"/>` + L('M15 15l5.5 5.5', 3.4)),
  lab: svg(24, L('M4 6h16M4 12h16M4 18h16', 2.2) + F('M13 2.5h4.5v7H13zM6 8.5h4.5v7H6zM11 14.5h4.5v7H11z')),
  save: svg(24, F('M4 3h13l4 4v14H4z') + P('M8 3.5h8v5.5H8zM7 13h11v8H7z') + F('M13 4.5h2v3.5h-2zM9 15h7v1.5H9zM9 18h7v1.5H9z')), film: svg(24, F('M2 5h20v14H2z') + P('M4 7h2v2H4zM4 11h2v2H4zM4 15h2v2H4zM18 7h2v2h-2zM18 11h2v2h-2zM18 15h2v2h-2zM9.5 8l6 4-6 4z')),
  export: svg(24, L('M12 15V3.5M7.5 8 12 3.5 16.5 8M4 13v7.5h16V13', 2.6)), import: svg(24, L('M12 3v11.5M7.5 10l4.5 4.5 4.5-4.5M4 13v7.5h16V13', 2.6)), paste: svg(24, F('M5 4h14v17H5z') + P('M8 9.5h8v1.6H8zM8 13h8v1.6H8zM8 16.5h5v1.6H8z') + F('M9 2h6v4H9z') + P('M8.3 4h.8v2.7h5.8V4h.8v3.5H8.3z')),
  restart: svg(24, F('M4 4h3v16H4zM20 4v16L8.5 12z')), camera: svg(24, F('M2 7h13v11H2zM16.5 11 22 7.5v10L16.5 14z')), smoke: svg(24, F('M6.5 19a4.5 4.5 0 0 1-.6-8.96A5 5 0 0 1 14.5 7a4 4 0 0 1 5 5.1A3.6 3.6 0 0 1 18.5 19z') + L('M3 22h12M18 22h3', 1.8)),
  hide: svg(24, L('M4 9l8 7 8-7', 3.2)), show: svg(24, L('M4 15l8-7 8 7', 3.2)), play: svg(24, F('M7 4l13 8-13 8z')), up: svg(24, L('M5 14.5 12 7l7 7.5', 3.2)), down: svg(24, L('M5 9.5 12 17l7-7.5', 3.2)), exit: svg(24, F('M3 3h11v4h-2.5V5.5h-6v13h6V17H14v4H3z') + L('M10 12h10M16.5 8l4 4-4 4', 2.6)),
  undo: svg(24, L('M8 5 4 9.5 8.5 14M4.5 9.5H14a5 5 0 0 1 0 10H9', 2.8)), edit: svg(24, F('M15.5 3.5l5 5L9 20l-6 1 1-6z') + P('M14 7l3 3-1 1-3-3z')), phases: svg(24, `<circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2.6"/>` + L('M12 8.5V13l3.5 2M9.5 2h5', 2.4)),
  brick: svg(34, F('M4 11h26v14H4z') + P('M9 11h2.4v14H9zM22.6 11H25v14h-2.4z') + H('M14 15.5h6v5h-6z')), fill: svg(34, F('M7 4h20v27H7z') + P('M10 7h5v5h-5zM19 7h5v5h-5zM10 15h5v5h-5zM19 15h5v5h-5zM10 23h5v5h-5zM19 23h5v5h-5z') + H('M11 8h3v3h-3zM20 8h3v3h-3zM11 16h3v3h-3zM20 16h3v3h-3zM11 24h3v3h-3zM20 24h3v3h-3z')),
  load: svg(32, F('M4 3h24v4H4zM6 7h4.5v18H6zM21.5 7H26v18h-4.5zM3 25h26v4H3z') + H('M14 9h4v8h3.5L16 23.5 10.5 17H14z')),
  tips: svg(32, F('M16 2.5c-5.3 0-9 3.8-9 8.6 0 3.4 1.9 5.3 3.2 7 .8 1 1.2 1.9 1.3 3.4h9c.1-1.5.5-2.4 1.3-3.4 1.3-1.7 3.2-3.6 3.2-7 0-4.8-3.7-8.6-9-8.6z') + F('M11.8 23.2h8.4v2.3h-8.4zM13 27h6v2.3h-6z') + P('M15 8h2.2v5H15zM15 14.7h2.2V17H15z')),
  rebuild: svg(32, L('M26 16a10 10 0 1 1-3.2-7.3', 3.4) + F('M27.5 3v9.5H18z')),
  gear: svg(32, F('M13.7 2.5h4.6l.8 3.6 2.3 1 3.2-2 3.2 3.3-2 3.1 1 2.4 3.7.8v4.6l-3.7.8-1 2.3 2 3.2-3.2 3.2-3.2-2-2.3 1-.8 3.7h-4.6l-.8-3.7-2.4-1-3.1 2-3.3-3.2 2-3.2-1-2.3-3.6-.8v-4.6l3.6-.8 1-2.4-2-3.1 3.3-3.3 3.1 2 2.4-1z', 'transform="translate(1.3 1.3) scale(.92)"') + `<circle cx="16" cy="16.4" r="4.6" fill="var(--ico-bg)"/>`),
  chevron: svg(16, L('M3 5.5 8 10.5l5-5', 2.4)), close: svg(24, L('M5 5l14 14M19 5 5 19', 3)), prev: svg(24, L('M15 4 7 12l8 8', 3.2)), next: svg(24, L('M9 4l8 8-8 8', 3.2)),
  pause: svg(24, F('M5 4h5v16H5zM14 4h5v16h-5z')), home: svg(32, F('M16 5 27 11v11L16 28 5 22V11z') + P('M16 7.8 23.8 12 16 16.3 8.2 12z') + P('M17 18l8-4.4v7.5l-8 4.3z', 'opacity=".45"')),
  bin: svg(24, F('M4 6h16v2.6H4zM9 3h6v2H9zM5.5 10h13l-1 11h-11z')),
};
