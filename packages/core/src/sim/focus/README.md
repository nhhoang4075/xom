# Focus simulation

Purpose: per-user focus session state inside `SpaceSim`, driven by the pure state machine in `#src/rules/focus.ts` (`spec/04-realtime.md` §10, `spec/02-domain.md` §4.1).

## Files

| File | Exports | Role |
| --- | --- | --- |
| `sim-focus.ts` | `FocusTracker`, `startFocusSession`, `stopFocusSession`, `confirmFocusCheck`, `replaceFocusSession`, `setShowFocusing`, `transferFocusTracker`, `endFocusOnLeave`, `disconnectFocus`, `reconnectFocus`, `syncFocusZoneRhythm`, `advanceFocus` | Handles focus lifecycle, check-in resend, cross-space replacement and transfer, work-time segments across shared rhythms, and the `focus_started` / `focus_confirmed` / `focus_rhythm_changed` / `focus_ended` facts. Presence activity follows `Avatar.showFocusing`, also when it changes during a session. |
