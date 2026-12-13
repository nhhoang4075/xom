# s/[spaceId]/_components

Components of the space screen. They receive the `WorldModel` and data from `page.tsx`.

## Files

| File | Responsibility |
| --- | --- |
| `world-map.tsx` | `WorldMap`: mounts the Phaser world view (`@xom/world-view`) and gives its canvas the role, focus and label of spec/10-ui.md sections 7.1 and 7.2. The scene reads the `WorldModel` every frame; React only mounts and unmounts it. |
| `world-map.css` | Map canvas styles. |
| `loading-cover.tsx` | Cover with the xóm name and a moving bar until the first snapshot and the space are loaded. |
| `space-error.tsx` | Full-screen errors: not a member, removed, not found, cannot enter, cannot load; always with a way back. |
| `map-text-alternative.tsx` | `MapTextAlternative`: text version of the map for screen readers, listing rooms and people present (spec/10-ui.md section 7.2). |
| `chat-panel.tsx` | `ChatPanel`: switches between Phòng, Xóm and Trực tiếp. Shows paginated space and zone history, handles message deletion, and formats send errors with `formatChatError`. |
| `dm-history-view.tsx` | `DmHistoryView`: shows the DM thread list and paginated conversation history in the Trực tiếp tab. |
| `chat/` | Presentational parts of the chat panel: `ChatMessageList` (grouped bubbles, times, hover/focus delete with a confirm dialog, "Tin đã bị xoá"), `ChatComposer` with the `@` suggestion popup (`MentionSuggest`), `MessageText` (mention chips), `DmThreadList` and `DmConversation` for the Trực tiếp tab. They take data and callbacks as props. |
| `member-panel.tsx` | `MemberPanel`: members grouped by room, lobby and not in the xóm, with a name search. |
| `knock-card.tsx` | `KnockCard` and `KnockItem`: pending requests to enter a locked room, with accept and decline; the timeout comes from `KNOCK_TTL_MS` in `@xom/core/rules`. |
| `coffee-radio.tsx` | `CoffeeRadio`: marker on the pantry radio and the shared music. Plays the configured YouTube video through the embedded player (200×200 px, visible while sound plays), seeks it to the world's start time when it drifts more than 1.5 s, and sets the player volume from distance, master and radio device volume. Shows "Bật âm thanh" when the browser blocks autoplay and a message when the link is missing or the video refuses embedding. |
| `youtube-player.ts` | Loads the YouTube IFrame Player API once and creates the radio player; `COFFEE_RADIO_VIDEO_ID` comes from `NEXT_PUBLIC_COFFEE_RADIO_YOUTUBE_URL`, or the default video when it is unset. |
| `interact-prompt.tsx` | `InteractPrompt`: floating prompt next to nearby map interactables (keyboard `E` shortcut on desktop, 44 px icon button on touch devices for table tennis). |
| `table-tennis-dialog.tsx` | `TableTennisDialog`: overhead casual table tennis dialog with scoreboard (progress-to-7 pips and serving dot), court (net posts, rally chip from 3, ball lifted by `ball.z` over a shadow on the table, bounce ring at `lastBounce`, paddle nudge on `swingSeq`, smash and spin marks on the ball), and a touch glide rail below the court. Left/Right or A/D move the paddle; Space, Up or W swing with spin from the held direction; on touch, a quick upward flick (24 px within 180 ms, spin from the sideways distance / 80) swings, a tap serves, and a 44 px icon button beside the rail swings. |
| `hud/` | Heads-up display pieces (dock, side panel, room chip, notices). See its README. |

## Notes

- `WorldMap` must wait for the space template before mounting the scene.
- Phaser touches `window` when imported, so the map module loads in the browser only.
- The canvas label comes from the map name shown to assistive technology.

## Testing

Tested indirectly through `apps/web/test/` helper tests. No component tests in this folder.
