# s/[spaceId]/_components

Components of the space screen. They receive the `WorldModel` and data from `page.tsx`.

## Files

| File | Responsibility |
| --- | --- |
| `world-map.tsx` | `WorldMap`: mounts the Phaser world view (`@xom/world-view`) and gives its canvas the role, focus and label of spec/10-ui.md sections 7.1 and 7.2. The scene reads the `WorldModel` every frame; React only mounts and unmounts it. |
| `world-map.css` | Map canvas styles. |
| `loading-cover.tsx` | Cover with the xóm name and a moving bar until the first snapshot and the space are loaded. |
| `space-error.tsx` | Full-screen errors: not a member, removed, not found, cannot enter, cannot load; always with a way back. A non-member can join an `open` xóm or ask to join an `approval` one here. |
| `map-text-alternative.tsx` | `MapTextAlternative`: text version of the map for screen readers, listing rooms (locked, live event) and people present (spec/10-ui.md section 7.2). |
| `recorder-notices.tsx` | Shows pending and live recorder state across the space. Only a targeted consent request opens the timed dialog. Closing it declines the request. |
| `recordings-panel.tsx` | Shows finished recordings under Thêm → Bản ghi. Fetches a fresh signed URL on each download and handles guest, denied, loading, empty and error states. |
| `chat-panel.tsx` | `ChatPanel` switches between Phòng, Xóm and Trực tiếp. It mounts a fresh `ChannelMessages` for each visit to a space or zone channel so late responses cannot update another visit. |
| `dm-history-view.tsx` | `DmHistoryView` shows DM threads and message history. `DmLoadStatus` offers a retry outside the scroll area for the thread list and the first message page. Older messages use the existing history button to preserve the reading position. |
| `chat/` | `ChannelMessages` merges paginated history with live and pending messages. `ChatMessageList` groups bubbles and handles delete confirmation. `ChatScrollArea` preserves the reading position when loading history and follows new messages within 24 px of the bottom in all three channels. `ChatComposer` offers suggestions through `MentionSuggest`. `MessageText` renders mentions. `DmThreadList` and `DmConversation` serve the Trực tiếp tab. |
| `member-panel.tsx` | `MemberPanel`: members grouped by room, lobby and not in the xóm, with a name search; the photo opens the member's profile in a new tab. |
| `knock-card.tsx` | `KnockCard` and `KnockItem`: pending requests to enter a locked room, with accept and decline; the timeout comes from `KNOCK_TTL_MS` in `@xom/core/rules`. |
| `interact-prompt.tsx` | `InteractPrompt`: floating prompt next to nearby map interactables (keyboard `E` shortcut on desktop, 44 px icon button on touch devices for table tennis). |
| `use-collab-route.ts` | `useCollabRoute`: the open whiteboard or note as route state (`?board=` or `?note=` with the SpaceItem id, or with the `notesCollabDocId` of an event for its minutes); only one is open at a time. |
| `coffee-radio.tsx`, `coffee-radio.module.css` | `CoffeeRadio`: the built-in coffee corner radio. Draws the placeholder (a 1×1 tile marker and, when you are within two tiles, a ring showing its reach) and plays the station's playlist from `lib/world/radio-stations.ts` in one audio element, seeking to the shared position from `radio-playback.ts`. Fades with distance, shows "Bật âm thanh" when the browser blocks autoplay and "Radio chưa có bài nào" when no track file is in place. |
| `table-tennis-dialog.tsx` | `TableTennisDialog`: the seated player's table tennis dialog. Throttles aim sends to 50 ms and predicts its own swing locally (one paddle nudge per accepted swing, at most once per `SWING_COOLDOWN_MS`) so feedback does not wait for the 15 Hz tick; a dashed target shows where the paddle is heading. In the waiting and result phases a link reopens the guide. |
| `table-tennis-court.tsx` | `TableTennisCourt`: the top-down table shared by play, practice and watching: paddles (nudge keyed on `swingSeq`, optional name label), aim target, net posts, ball lifted by `ball.z` over its shadow, bounce ring at `lastBounce`, smash and spin marks, rally chip from 3 and the status pill. Ball and paddle positions are CSS variables on the court element, set each display frame from `TableTennisMotion` (`lib/world/table-tennis-track.ts`), not from React; with reduced motion the newest World frame is drawn as is. Marks and the ring change when the drawn ball gets there. |
| `table-tennis-pad.tsx` | `TableTennisPad`: the court with its input surface, the touch glide rail, the 44 px "Đập bóng" button and the paddle range input. |
| `table-tennis-scoreboard.tsx` | `TableTennisScoreboard`: names, scores, progress-to-7 pips and the serving dot. |
| `table-tennis-guide.tsx` | `TableTennisGuide`: skippable guide with steps for pointer or touch and a local three-ball practice on `TableTennisPractice` from `@xom/core/sim`. Sends nothing to World and takes no seat. Shown before the first join on this machine (`xom:tableTennisGuideSeen`), then from the dialog link. |
| `table-tennis-spectator-dialog.tsx` | `TableTennisSpectatorDialog`: read-only view of `table_tennis:spectator_state` with north at the top, names beside the paddles and no controls; the ball is hidden while disconnected. |
| `use-table-tennis-spectator.ts` | `useTableTennisSpectator`: sends `table_tennis:watch` and `unwatch`, keeps the frames of the watched table only, re-sends watch after a reconnect, and turns `watch_ended` and watch rejections into toasts. Watching starts from the "Xem trận" action on the full-table toast. |
| `hud/` | Heads-up display pieces (dock, side panel, room chip, notices). See its README. |
| `board/`, `note/` | The whiteboard and note overlays (S11). See their READMEs. |

## Notes

- `WorldMap` must wait for the space template before mounting the scene.
- Phaser touches `window` when imported, so the map module loads in the browser only.
- The canvas label comes from the map name shown to assistive technology.

## Testing

Tested indirectly through `apps/web/test/` helper tests. No component tests in this folder.
