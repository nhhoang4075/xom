# Focus simulation

Purpose: per-user focus session state inside `SpaceSim`, driven by the pure state machine in `#src/rules/focus.ts` (`spec/04-realtime.md` §10, `spec/02-domain.md` §4.1).

## Files

| File | Exports | Role |
| --- | --- | --- |
| `sim-focus.ts` | `FocusTracker`, `startFocusSession`, `stopFocusSession`, `confirmFocusCheck`, `replaceFocusSession`, `endFocusOnLeave`, `disconnectFocus`, `reconnectFocus`, `syncFocusZoneRhythm`, `advanceFocus` | Handles `focus:start`, `focus:stop`, `focus:confirm`, 60-minute `focus:check` prompts, 10-minute check timeouts, 2-minute disconnect grace, 12-hour cap, cross-space replacement, and `focus_started` / `focus_confirmed` / `focus_ended` facts. |
