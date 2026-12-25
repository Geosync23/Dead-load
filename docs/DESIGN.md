# Design: what this game is and what we have learned

## The idea
A big, beautiful physics toy about taking buildings down. You read how a structure carries its load, take away the right part, and the load moves until something gives. It should feel like a slice of a finished, high-production game, not a tech demo. Free play came first and must survive whatever game is built on top.

## Pillars
1. **Physics drives everything.** The load is really solved, damage grows under sustained load, rubble is the building. Nothing is scripted.
2. **Tension before release.** Structures creak, warn and wear out over time. "It settled, so it is safe" must never be true for an overloaded building.
3. **Every piece matters.** Rubble stays. Some volume may turn to powder, the rest lies there.
4. **Strategy through structure.** Different buildings and materials ask for different plans. Steel should be hard but beatable.
5. **Easy hands.** One tap does something great. Touch first, big targets, controls that step aside.
6. **Beauty.** Late golden hour, miniature city block, warm low sun. Not dark, not neon.

Slightly unreal is fine when it is more fun: the giant bucket, the strongest quake, the lab's Wild group.

## Look
- Diorama city, long lens far out, widening to a person's view up close.
- HUD like a demolition contractor's kit: chalk-white panels, near-black ink, one signal red-orange `#f0431e`, condensed bold type.
- Everything is procedural: textures, models, sound.

## Decisions, with reasons
| Topic | Decision | Why |
| --- | --- | --- |
| Concrete colour | One even colour, always. Only cracks show damage | Tint gave away which parts would fall before gravity did, and looked like a model swap. Raised three times by the owner |
| Load information | Lives in the load view only | Same reason |
| Breaking off | A piece keeps its sagged shape, colour and speed | The old visible snap at the moment of breaking was the most disliked thing in v1 |
| Speed | 1x by default, slow motion optional | Replays made slow motion unnecessary as a default |
| Strength | Between v1 (too frail) and v3 (too strong) | Tuned by play |
| Dust | Each piece sheds once; settled heaps are silent | Piles used to pump out dust for ever |
| Smoke | Classic cards by default, volumetric optional | Cost on phones; cards have crisp definition |
| Two fingers | Always slide the camera, never turn it, in every tool | Owner's request. Three fingers orbit |
| Camera shake | First big hit in full, long rumble only a tremble. Off / Light / Full | It was almost non-stop. It must not disappear either |
| Glass | Breaks when its opening goes out of square; weak panes first | It is the early warning, but a building that holds must keep most of it |
| Steel frames | Columns, beams, floor trusses, steel cores. **No X-bracing across windows** | Real towers do not look like that. Diagonals only in roof trusses, transfer trusses, stays |
| Steel behaviour | Bends and groans, then tears | Hard to sever, not impossible |
| Tipping | No brake while tipping, plus a push of 1.5 once a tower leans. Former behaviour stays available, marked "Old way" | Owner's request: a top-heavy tower must come down with force |
| Cars | Crushed, never removed, always solid | "Clipping through the world is never acceptable" is a rule for everything visible |
| Petrol station | Pumps, then the tank: rolling fireball, burning debris, real damage to whatever landed there | The most loved piece of collateral damage |
| Wave | Aimable, from gentle to absurd force | It used to miss the building and do nothing |
| Quake | Mild at the low end, ruinous at the top | Owner's request |
| Neighbourhood | Real physics in coarser pieces, asleep until hit | Affordable, and more fun than fakes |
| Impacts | Do not turn every impact up. Only long falls of large parts may hit harder | Most impacts already feel right |
| Physics lab | Deep, easy, playful; also the way the owner finds new defaults | Settings can be copied as text and sent |

## Game modes
The splash screen (loved by the owner, leave it alone) leads to a main menu: Free destruction, or Game modes. Free play stays untouched beside all of them.

**A mode is presented, not just explained.** Dot Plumb, site foreman, introduces it in a few short beats with camera moves, then stays: comments on what you picked, calls every turn, reacts to the outcome. Never verbose, never leaving the player guessing. Big calls ("Your turn", "Hands off", "It held") mark each phase.

### Built
**Keep It Standing.** Each turn pull out one piece; its points are the tonnes resting on it. Then ten seconds hands off. Still standing: banked. Walk away any time and keep everything; if it falls first, keep half. Twelve turns at most. The clock stops while you think, wear carries over between turns. Six buildings, three star marks each in tonnes.
Why ten seconds: waiting for true rest took more than 25 s a turn and was dull.

**Drop Zone.** Land the building inside a painted outline with a limited number of charges, three tries per job. Score: share of the surviving mass inside the paint, minus 5 per lost house (30 at most). If it stays up and charges are left, you may place them. Five jobs from straight down to The Spire along a closed street.

Balance comes from bots (`test/jenga.mjs`, `test/drop.mjs`): greedy play ends after 2 to 7 turns, careful play lasts up to 16; every job has shown results from one to three stars depending on the plan.

### Pitched, listed in the menu as "Later"
1. **Contracts:** a budget, a target, neighbours to protect. Unspent money buys better tools. Suggested as the main game.
2. **One Shot:** a single charge or cut, the same building for everyone each day, replays to share. Suggested as the daily hook.
3. **Three Acts:** three turns; the building creaks and shifts between them. The very first idea for the game.
4. **Chain Reaction:** one trigger, each building must knock down the next.
5. **Inspector:** find the hidden flaw with load view and sound, then use the least force.

The petrol station is a natural bonus or fine in any of them.

### Dot
Dry, warm, unhurried, fond of buildings and of tea. Thirty-one years in the trade. Speaks in one or two short sentences. Teases, never mocks. Lines come in small sets so they do not repeat at once.

## Voice
Plain and dry. Building blurbs carry a small joke about the structure and often a hint. No exclamation marks, no lecture.
