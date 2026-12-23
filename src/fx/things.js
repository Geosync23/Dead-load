// What kind of street furniture an id stands for. The neighbourhood data is only fetched when something in it breaks.
let types = null, asked = null;
const fetchTypes = () => asked || (asked = import('../shared/hood.js').then(m => { types = new Map(m.HOOD.things.map(t => [t.id, t.type])); }).catch(() => { types = new Map(); }));
/** calls back at once when the type is known, else as soon as it is */
export function withType(ev, f) { if (ev.type) f(ev.type); else if (types) f(types.get(ev.id) || 'box'); else fetchTypes().then(() => f(types.get(ev.id) || 'box')); }
