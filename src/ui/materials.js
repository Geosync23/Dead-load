// What a building is made of. The choice is remembered per building; a building may support only some of them (meta.mats).
const svg = body => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`, F = d => `<path d="${d}" fill="currentColor"/>`, P = d => `<path d="${d}" fill="var(--ico-bg)"/>`;
export const MATS = [
  { id: 'default', name: 'Default', line: 'The game as you know it', pic: svg(F('M4 4h16v16H4z') + P('M7 7h2.5v2.5H7zM14.5 7H17v2.5h-2.5zM7 14.5h2.5V17H7zM14.5 14.5H17V17h-2.5z')) }, // concrete section with its four bars
  { id: 'concrete', name: 'Concrete', line: 'Weaker and brittle, more powder', pic: svg(F('M4 4h16v16H4z') + `<path d="M13 3l-3 5.5 4 3-3.5 4.5 2 5" fill="none" stroke="var(--ico-bg)" stroke-width="2.2"/>`) },
  { id: 'steel', name: 'Steel', line: 'Bends and groans before it goes', pic: svg(F('M4 3h16v4.5h-5.7v9H20V21H4v-4.5h5.7v-9H4z')) },
];
export const matById = id => MATS.find(m => m.id === id) || MATS[0];
export const allowed = b => { const l = b && Array.isArray(b.mats) ? MATS.filter(m => b.mats.includes(m.id)) : []; return l.length ? l : MATS; };
export const matFor = (b, wish) => { const l = allowed(b); return (l.find(m => m.id === wish) || l[0]).id; };
