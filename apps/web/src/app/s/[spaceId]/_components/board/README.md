# Whiteboard overlay (S11)

Opened with E next to a whiteboard, or by the route state `/s/:spaceId?board=:spaceItemId`. E matches the map item's `templateObjectKey` with the one in `GET /spaces/:spaceId/collab-docs`; the same list gives the room of the board (`use-board-zone.ts`).

| File | Does |
| --- | --- |
| `board-overlay.tsx` | Top bar (name, people, save state, close), view only for guests and phones |
| `board-canvas.tsx` | Excalidraw bound to the Yjs document and to awareness (named cursors in the person's photo colour). Loaded without SSR |

The connection is opened by `hooks/use-collab-session.ts`, shared with the note overlay. The sync rules are in `lib/collab/`. Each element is one entry of a Y.Map; the higher `version` wins, so strokes made offline on two machines all survive. A closed board with unsent changes keeps its connection until the server has them. "Open a file" is off because it drops elements without marking them deleted, which would bring them back for everyone else.
