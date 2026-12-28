# Note overlay (S11, F-COL-02)

Opened with E next to a note board, or by the route state `/s/:spaceId?note=:spaceItemId`. Each `note_board` SpaceItem has one Note, so the doc name is `space/{spaceId}/note/{spaceItemId}`. The minutes of an event (F-COL-03) open in the same overlay from the event view, with `notesCollabDocId` in place of the SpaceItem id.

| File | Does |
| --- | --- |
| `note-overlay.tsx`, `note-overlay.module.css` | Opens the session of the note, shows the top bar (name, people, save state, close), the refusal text, and the editor after the first sync. View only for guests and phones. Esc closes it, except while an input method is composing |
| `note-editor.tsx`, `note-editor.module.css` | Tiptap bound to the Yjs document and to awareness, text `lg`, at most 680 wide. Loaded without SSR |
| `note-toolbar.tsx` | Formatting buttons, undo and redo. Hidden when view only |
| `note-caret.ts` | Draws the caret and selection of the other people with their name and photo colour, taken from `userId` and never from a colour another browser sends |

The connection, offline edits and save states come from `lib/collab/` and `hooks/use-collab-session.ts`, shared with the whiteboard.
