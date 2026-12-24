> Superseded by the documents one level up. Kept as background: these were the interface agreements while the first six versions were built. "CONTRACT.md" is architecture.md here.

# Dead Load v4 - replays and save states (UI against src/session.js and src/platform.js)
A replay/state file ("tape") is JSON: building, seed, quality and the list of actions with their exact step. The sim is exactly repeatable. Files are a few KB, extension `.deadload`.

## session (createUI gets it as `session`, also window.__game.session)
 session.mode                      'live' | 'replay' ; session.busy  true while rushing (loading a state, seeking)
 await session.capture(kind)       -> tape of everything done since the building was built (kind 'replay' | 'state')
 session.play(tape)                watch from the start.  session.restore(tape)  bring a saved state back, then play on live
 session.seek(step)                forwards rushes, backwards rebuilds and rushes ; session.takeOver() stop watching, carry on playing from this moment
 session.stop()                    leave the replay: fresh build of the same building
 session.follow                    true: camera as recorded, false: free. Turn it off when the user moves the camera during a replay; offer a button to turn it on again.
 session.on(fn)                    fn({type}): 'start' {tape,end,marks:[{n,kind}]} | 'progress' {v 0..1} while busy | 'arrived' | 'end' | 'live' | 'drift' (result differs from the recording: older game version) | 'error' {message} | 'building' {id}
 stats.tape = {n,end,ff,done} during replays ; 60 steps = 1 simulated second ; stats.still = nothing is moving
 tape.ui is free for UI data (group delays, stagger, chosen group, name, date): set it before saving, read it after restoring.
## platform
 await platform.store.get(key) / set(key, json) / del(key) / keys(prefix)     durable storage; platform.store.durable false = only for this visit (tell the user to export)
 await platform.exportFile(name, text) -> 'saved' | 'shared' | 'copied' | 'cancelled' | 'failed'
 await platform.importFile() -> text | null ; also platform.pasteText()
 An Android app implements window.DeadLoadNative (documented at the top of src/platform.js); nothing else changes.
## UI
 Save states: 3 slots PER BUILDING? No: 3 slots in total, each remembers its building, a small thumbnail (canvas), name, charges per group, date. Save / Load / overwrite with confirm / delete. Reachable in one tap from the C4 tray (and from the menu for other tools). Load brings back building, charges, groups, phase times and earlier damage.
 After a run: the result card offers "Watch replay" and "Run it back" (= restore the state from just before the last detonation, kept automatically as "Last setup").
 Replay player: play/pause, restart, speed 0.1 / 0.25 / 0.6 / 1, timeline with markers for blasts, waves, hits; drag or tap to jump; camera: Recorded / Free; Take over; Save; Export; Close. Tools hidden, HUD minimal, load view and smoke still switchable.
 Library: list of saved replays (up to 20) with thumbnail, name (rename), building, date, length; Play, Export, Delete; Import button. Import errors in plain words.
