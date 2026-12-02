# Door

Purpose: Whether a door may open and whether it is open now. The server and the client model run the same rules. Part of the pure simulation (see `../README.md`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `door-gates.ts` | Door gates, `DoorHooks` | Pure rules that say whether a door MAY open (spec/12 §4.3a). `DoorGate<S>` is `(door, subject, context) => DoorGateVerdict` (`{ open: true }` or `{ open: false; reason }`), asked once per subject standing in a door's trigger. `syncDoors` asks the gates in order; the first denial keeps the door closed for that subject; the door opens when at least one subject near it is allowed (a denied and an allowed subject near the same door: open). No gate denies means the old proximity rule. Built-in gates, each a small function registered by the host with `builtInDoorGates(map, entry)`: `areaDoorGate` (door stays closed while the area it belongs to is locked), `zoneLockDoorGate` (closed for a subject outside a locked zone), `zoneAccessDoorGate` (closed for a subject the zone gate would refuse: private without access, reserved). Both zone gates ask the same `EntryVerdict` the avatar step uses (`entry` callback, `decideZoneEntry` underneath) and let a subject already inside the zone through. Which area and zone a door belongs to is data on the door itself: `MapDoor.areaKey` (the area whose gate the door stands in, or `null`) and `MapDoor.zoneKey` (the `mapKey` of the zone the door leads into, or `null`; `door:entrance` has neither). Doors have no geometry guess at runtime: `scripts/gen-team-office-map.ts` derives both fields once from the export and writes them into `team-office.data.ts` (see `maps/README.md`). The zone gates turn `zoneKey` into the zone id of the running map (template ids on the client, database ids on the server) through the map zones, so the same data serves both. A new rule is one gate function passed in `SpaceSimOptions.doorGates` (server) or registered in the client model; `syncDoors` does not change. |
| `door-sync.ts` | `syncDoors`: sets each door open or closed | `syncDoors(map, subjects, { gates, hooks, now })`: a door is open while at least one subject has its foot point inside one of the door's trigger shapes and every gate allows that subject (see `door-gates.ts`); a door never closes while a subject's foot box still overlaps its closed collider (it would trap the avatar); `hooks.onOpen`/`onClose` run only when `setDoorOpen` reports a change and cannot change the decision; doors with a `press` trigger are skipped, but gates and hooks already work for them once they run. |

## Notes

- Open TODO in `door-sync.ts` (kept on purpose, spec reference retained in the code): handle press triggers once an interact message exists in spec/04.
