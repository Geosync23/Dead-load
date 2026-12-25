// Every number worth playing with, in one place. The simulation reads them as P.<id>, the lab builds its sliders from this table,
// recordings store what differs from the default. Defaults ARE the shipped game.
// toggle: shown as a switch (0 or 1); old: it brings back how the game used to behave, marked as such.
// live: takes effect at once; otherwise with the next rebuild. log: slider moves by ratio.
const p = (id, group, label, min, max, def, o = {}) => ({ id, group, label, min, max, def, live: true, ...o });
export const GROUPS = [
  ['world', 'World', 'The rules everything obeys'], ['frame', 'Structure', 'How well it holds together'], ['fall', 'Falling and tipping', 'What happens once it lets go'],
  ['hit', 'Impact', 'When things meet'], ['steel', 'Steel and rebar', 'What bends before it breaks'], ['blast', 'Explosives', ''], ['rubble', 'Rubble and dust', ''], ['wild', 'Wild', 'Physics nobody asked for'],
];
export const PARAMS = [
  p('gravity', 'world', 'Gravity', 0, 40, 9.81, { unit: 'm/s²', note: 'Moon 1.6, Earth 9.8, Jupiter 24.8' }),
  p('air', 'world', 'Air resistance', 0, 1, .03, { note: 'Drag on everything that falls' }),
  p('friction', 'world', 'Friction', 0, 2, .72, { note: 'Low: rubble slides like ice', live: false }),
  p('bounce', 'world', 'Bounciness', 0, .9, .02, { live: false }),

  p('strength', 'frame', 'Overall strength', .1, 5, 1, { log: true, unit: '×', note: 'Every joint in the building' }),
  p('tension', 'frame', 'Resistance to tearing', .1, 5, 1, { log: true, unit: '×' }),
  p('compression', 'frame', 'Resistance to crushing', .1, 5, 1, { log: true, unit: '×' }),
  p('shear', 'frame', 'Resistance to shearing', .1, 5, 1, { log: true, unit: '×' }),
  p('reserve', 'frame', 'Safety margin', .5, 3, 1, { log: true, unit: '×', live: false, note: 'How generously the engineer sized it. Low: one lost column is enough' }),
  p('creepAt', 'frame', 'Load where wear begins', .3, 1, .72, { note: 'Share of its strength a joint can carry for ever' }),
  p('creep', 'frame', 'Speed of wear', 0, 10, 1, { unit: '×', note: '0: overloaded joints never give up' }),
  p('soft', 'frame', 'Softening', 0, 1, .8, { note: 'How much a cracked joint sheds its load to its neighbours' }),
  p('mass', 'frame', 'Weight of the material', .3, 4, 1, { log: true, unit: '×', live: false }),
  p('sag', 'frame', 'Visible sagging', 0, 20, 5, { unit: '×' }),

  p('oldBrake', 'fall', 'Brake towers while they tip', 0, 1, 0, { step: 1, toggle: true, old: true, note: 'How it was before: a tower that starts to tip is slowed down like settling rubble. Off: only what has landed is braked' }),
  p('tipDrag', 'fall', 'Brake on large pieces that have landed', 0, 1.5, .6, { note: 'Helps big rubble come to rest' }),
  p('tipSpin', 'fall', 'Brake on their rotation', 0, 3, 1, { note: 'The same for turning over' }),
  p('topple', 'fall', 'Swing over faster', 0, 4, 1.5, { note: 'Once a large part leans, it topples with extra force. Real towers start slowly; this one does not wait. 0 is pure physics' }),
  p('whole', 'fall', 'Large parts stay in one piece', .2, 6, 1, { log: true, unit: '×', note: 'High: a tower comes down as one body. Low: it crumbles on the way' }),
  p('carry', 'fall', 'Momentum kept when breaking through', 0, 1, .96, { note: 'What is left of the speed after smashing something' }),
  p('maxSpeed', 'fall', 'Top speed', 10, 120, 46, { unit: 'm/s' }),
  p('hinge', 'fall', 'Grip of the hinge at the foot', 0, 6, 1, { unit: '×', note: 'Reinforcement at the break holds the foot while the top swings over' }),
  p('slam', 'fall', 'Extra force of a long fall', 0, 10, 0, { note: 'Hits by large pieces grow with the height they fell from. Everything else stays as it is' }),
  p('slamAt', 'fall', 'Counts from a fall of', 2, 60, 12, { unit: 'm' }),
  p('quakeOnHit', 'fall', 'Ground shakes when it lands', 0, 3, 0, { note: 'Large impacts shake the site and the neighbours' }),

  p('impact', 'hit', 'Damage from impacts', 0, 6, 1, { unit: '×' }),
  p('crush', 'hit', 'Resistance of loose pieces', .2, 5, 1, { log: true, unit: '×' }),
  p('pieces', 'hit', 'Pieces per break', 2, 12, 5, { step: 1 }),
  p('powder', 'hit', 'Turned to powder', 0, 1, .35, { note: 'Share of the smallest bits that is lost as dust' }),
  p('hard', 'hit', 'Hardness of contact', 8, 90, 30, { unit: 'Hz', live: false }),
  p('glass', 'hit', 'Toughness of glass', .1, 10, 1, { log: true, unit: '×' }),

  p('rebar', 'steel', 'Rebar strength', 0, 8, 1, { unit: '×' }),
  p('rebarBend', 'steel', 'Rebar bending resistance', 0, 8, 1, { unit: '×' }),
  p('rebarLen', 'steel', 'Rebar stretch before it snaps', .3, 4, 1, { unit: '×' }),
  p('oldHinge', 'steel', 'Folded steel holds on to the end', 0, 1, 0, { step: 1, toggle: true, old: true, note: 'How it was before: a folded joint keeps its full strength until it is stretched apart, and can hold up a falling tower. Off: it weakens as it turns and carries' }),
  p('hingeFade', 'steel', 'How quickly folded steel gives way', .1, 5, 1, { log: true, unit: '×', note: 'High: one groan and it lets go. Low: it hangs on. No effect while the old way is on' }),
  p('steelYield', 'steel', 'Steel strength', .2, 5, 1, { log: true, unit: '×' }),
  p('steelBend', 'steel', 'Steel bending resistance', .1, 8, 1, { log: true, unit: '×', note: 'Low: beams fold like wire. High: they spring the building apart' }),
  p('steelTough', 'steel', 'How far steel bends before it tears', .2, 5, 1, { log: true, unit: '×' }),

  p('blastPower', 'blast', 'Explosive power', .1, 8, 1, { log: true, unit: '×' }),
  p('blastSize', 'blast', 'Blast radius', .3, 4, 1, { log: true, unit: '×' }),
  p('blastPush', 'blast', 'Push on pieces', 0, 8, 1, { unit: '×' }),

  p('settle', 'rubble', 'How soon rubble comes to rest', 0, 3, 1, { unit: '×', note: '0: it never quite stops' }),
  p('slide', 'rubble', 'Brake on settling rubble', 0, 8, 2),
  p('dust', 'rubble', 'Dust', 0, 4, 1, { unit: '×' }),
  p('detail', 'rubble', 'Most pieces moving at once', .3, 3, 1, { unit: '×', note: 'The big one for speed on phones' }),

  p('wind', 'wild', 'Wind', 0, 80, 0, { unit: 'm/s', note: 'Pushes on everything, harder higher up' }),
  p('windDir', 'wild', 'Wind direction', 0, 360, 45, { unit: '°', step: 5 }),
  p('gust', 'wild', 'Gusts', 0, 1, .4),
  p('tilt', 'wild', 'Tilt the world', 0, 35, 0, { unit: '°', note: 'Gravity pulls at an angle' }),
  p('tiltDir', 'wild', 'Tilt direction', 0, 360, 45, { unit: '°', step: 5 }),
  p('sink', 'wild', 'Soft ground on one side', 0, 1.5, 0, { unit: 'm', note: 'The foundation slowly settles, like in Pisa' }),
  p('chain', 'wild', 'Breaking joints explode', 0, 1, 0, { note: 'Chance that a snapping joint goes off like a small charge' }),
  p('magnet', 'wild', 'Black hole in the middle', -1, 1, 0, { note: 'Pulls loose pieces in, or pushes them away' }),
  p('float', 'wild', 'Rubble loses its weight', 0, 1.2, 0, { note: 'At 1 broken pieces hover, above it they rise' }),
  p('spin', 'wild', 'Whirlwind', 0, 1, 0, { note: 'Loose pieces circle the site' }),
];
export const DEFAULTS = Object.fromEntries(PARAMS.map(q => [q.id, q.def]));
export const byId = Object.fromEntries(PARAMS.map(q => [q.id, q]));
/** keeps only known ids and sane numbers that differ from the default */
export function cleanPhysics(o) { const r = {}; for (const q of PARAMS) { const v = o?.[q.id]; if (typeof v === 'number' && Number.isFinite(v)) { const w = Math.round(Math.min(q.max, Math.max(q.min, v)) * 1e4) / 1e4; if (Math.abs(w - q.def) > 1e-6) r[q.id] = w; } } return r; }
export const PRESETS = [
  { id: 'default', name: 'Default', text: 'The game as it is', set: {} },
  { id: 'old', name: 'Old way', text: 'As it was before: tipping towers are braked and get no push, folded steel never tires', set: { oldBrake: 1, oldHinge: 1, topple: 0 } },
  { id: 'heavy', name: 'Heavy fall', text: 'Tall buildings swing over and hit hard', set: { topple: 2.5, air: .005, maxSpeed: 75, slam: 3, quakeOnHit: .8, hinge: 1.6 } },
  { id: 'hollywood', name: 'Hollywood', text: 'Everything, more', set: { topple: 3, slam: 6, quakeOnHit: 1.8, blastPower: 1.8, blastPush: 2.5, maxSpeed: 90, dust: 1.8, impact: 1.6 } },
  { id: 'brittle', name: 'Biscuit', text: 'One tap and it crumbles', set: { strength: .45, whole: .4, powder: .8, pieces: 8, creep: 3, reserve: .8 } },
  { id: 'rubber', name: 'Rubber', text: 'Soft joints, strong steel', set: { bounce: .6, rebar: 6, rebarBend: .3, rebarLen: 4, whole: 3, sag: 15 } },
  { id: 'moon', name: 'Moon', text: 'One sixth of the weight, all of the fun', set: { gravity: 1.62, air: 0, maxSpeed: 80 } },
  { id: 'jupiter', name: 'Jupiter', text: 'Heavy going', set: { gravity: 24.8, maxSpeed: 100 } },
  { id: 'storm', name: 'Storm', text: 'Gusts strong enough to lean on', set: { wind: 45, gust: .8, reserve: .8 } },
];
