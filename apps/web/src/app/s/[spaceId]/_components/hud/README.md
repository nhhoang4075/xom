# In-space HUD

Purpose: the floating HUD of the in-space screen (S10, `spec/11-screens.md`; rules in `spec/10-ui.md` section 4.4). The map fills the screen; every HUD piece is a card floating 16 px from the edge.

## Files

| File | Responsibility |
| --- | --- |
| `hud.css` | Every HUD style, plus the screen shell (`.space-screen`, `.space-stage`) and `.sr-only`. Only `--xom-*` tokens. |
| `hud-frame.tsx` | The frame: a click-through grid with the start cluster (top left), notices (top centre), dock (bottom centre) and the side panel. Imports `hud.css`. |
| `space-card.tsx`, `space-menu.tsx` | Space name card and its menu (create invite, back to the home page, and in development only the collision overlay toggle). |
| `room-chip.tsx` | Room name, mode, people count and the lock toggle; the movement hint outside a room. |
| `dock.tsx` | Chat and People toggles (`aria-pressed`), unread badge on Chat, arrow keys move focus. |
| `side-panel.tsx` | The right panel: one of Chat or People, closed by default, close button. |
| `side-panel-state.ts` | Pure rules: panel titles, `nextPanel` (toggle or replace), `countsAsUnread`. |
| `use-side-panel.ts` | Open panel state; Escape closes it and focuses the map; the close button returns focus to the dock button. |
| `use-chat-unread.ts` | Counts live `chat:message` from other people while the Chat panel is closed; opening Chat resets it. |
| `connection-notice.tsx`, `door-notice.tsx` | Connection status banner; locked-door and own-knock cards for people outside the room. |
| `hud-icons.tsx` | Inline SVG icons on Lucide geometry (stroke 1.75). `lucide-react` is not installed. |

The knock notice for people inside the room is `../knock-card.tsx`; the panel contents are `../chat-panel.tsx` and `../member-panel.tsx`.

## Notes

- Cards are `Card` from `@xom/ui` with `padding="none"` and the `hud-card` class, which swaps in the HUD background, blur 20 with saturate 1.4, 1 px `hud-border`, `shadow-hud` and radius `lg`. Without `backdrop-filter` support the background is `hud-solid`. Reduced transparency is handled by the tokens (`--xom-blur-hud` and `--xom-color-hud` change).
- `.hud-card` sets `white-space: nowrap`. Only user-provided names ellipsise (`.hud-ellipsis`, with the fixed words in their own span). Chat messages and server error lines are the two places that wrap, on purpose.
- The frame has `pointer-events: none`; each card has `pointer-events: auto`.
- The side panel stays mounted while closed (`hidden`) so the chat draft, the selected tab and the member list survive closing it. Its DOM sits after the dock so Tab goes from the dock into the open panel.
- Breakpoints: 320 wide panel from 1024 to 1279; below 1024 the notices move under the start cluster; below 768 the panel is a bottom sheet. On coarse pointers and below 768 every HUD button is 44 px high.
- `Field` inputs here omit `type`, so the global `input[type="text"]` rule in `globals.css` does not override the `Field` styles.
- The space menu item "Hiện vùng va chạm" / "Ẩn vùng va chạm" exists only when `process.env.NODE_ENV !== "production"`. It drives `useCollisionDebug` (`apps/web/src/hooks/use-collision-debug.ts`), which `world-map.tsx` forwards to `WorldView.setCollisionDebug`. `?debug=collision` in the URL turns it on at load (development only). The Backquote key still toggles the overlay inside the world view, independent of this item.
- Not built because the data or feature does not exist yet: stars, level and fund on the space card, settings and manage items in the space menu, video strip, wallet, minimap, the 60 second bar on the waiting card.

## Testing

`apps/web/test/collision-debug.test.tsx` checks the dev toggle hook outside production. `apps/web/test/space-hud.test.tsx` renders the dock, room chip, side panel and knock card to static markup, checks the pure panel rules, and reads `hud.css` for the spec values (tokens, blur, fallback, click-through, nowrap, 320 and 44 px breakpoints).
