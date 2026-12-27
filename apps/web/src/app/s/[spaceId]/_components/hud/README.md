# In-space HUD

Purpose: the floating HUD of the in-space screen (S10, `spec/11-screens.md`; rules in `spec/10-ui.md` section 4.4 and 6.2, `design/screens/41-s9-s11.html` and `61-phone-space.html`). The map fills the screen; every HUD piece floats 16 px from the edge (12 px on phones).

## Files

| File | Responsibility |
| --- | --- |
| `hud-surface.module.css` | The floating-layer look every HUD card composes: HUD tokens, blur 20 with saturate 1.4, `hud-solid` fallback, `nowrap`, `pointer-events: auto`. |
| `hud-frame.tsx`, `hud-frame.module.css` | Click-through frame that places the slots: start cluster (top left), video strip (top middle), account cluster (top right), notices, minimap, dock, panel. `data-panel` shifts the strip left, `data-band` moves everything below the connection band, `data-overlay` lifts the panel to the overlay's top edge. |
| `space-card.tsx` | Xóm card: name with its menu (invite, settings and administration as "Sắp có", home, development-only collision overlay), stars and level from the space, and `FundChip`. |
| `fund-chip.tsx` | `FundChip`: the xóm fund balance from `GET /spaces/:spaceId/fund`, kept current by `wallet:changed`. Pressing it opens the "Quỹ xóm" side panel. |
| `invite-dialog.tsx` | Dialog that creates an invite link and copies it. |
| `room-chip.tsx` | Room name, mode, people count, the lock switch, "Đang có lịch: <tên>" while an event holds the room (F-CAL-05; "Sự kiện riêng" with its time on a second line when the player may not view it) and the shared rhythm (start, join, leave; stop only with `canStopRhythm`, from the core rule `zone.rhythm_stop`); "Sảnh" outside a room (a pill without the switch on phones). |
| `video-strip.tsx`, `video-tile.tsx`, `screen-share-tile.tsx`, `screen-share-tile.module.css` | Tiles from `useMedia()`: own tile first, then active screen share tiles (a large tile whose button opens the overlay on that share), speaking border, mic-off icon, "+n", the "Không nối được video" tile, and "Xem lưới". At most 6 tiles (2 on phones) counting your own and the shares; the cameras left out go to "+n" (`stripTiles` in `lib/media/video-grid.ts`). |
| `account-cluster.tsx` | `WalletChip`, bell and photo menu. The photo menu lists Trực tuyến and Bận directly, with a check on the current one. The photo and people panel show the server presence. Hidden on phones. |
| `vote-button.tsx` | `VoteButton`: the gold round button with the vote icon next to the account cluster while a vote is open (in the frame's `alert` slot, at the end of the left column, on narrow windows); pulses and shakes side to side to draw attention. Opens the "Bình chọn" panel, also in the "Thêm" menu. |
| `wallet-chip.tsx` | `WalletChip`: the personal Xu balance from `GET /me/wallets`, kept current by `wallet:changed`. Pressing it opens the "Ví" side panel; on phones "Ví" is in the "Thêm" menu instead. |
| `minimap.tsx` | Minimap: map, view frame, you and others as dots, zoom out / in buttons. The map button converts a click or tap to world coordinates through `minimap-destination.ts` and calls `WorldModel.walkTo`; keyboard activation targets the center. Focus returns to the world canvas so manual input can interrupt the walk. World positions from active room pings are rendered above the avatar dots. While ping is armed the same tap target selects a ping instead of calling GoTo. Hidden below 1100 px. |
| `emote-menu.tsx`, `emote-menu.module.css` | "Biểu cảm" button (not on phones) that opens a compact horizontal pill (`Popover` sized to content) with the six Fluent emote images in key order 1 to 6, from `lib/world/emote-art.ts`; a click calls `onSend` |
| `dock.tsx`, `dock.module.css` | Mic, camera (pressed, off and error tones, `canPublish` disables them), screen sharing in a zone (mode menu "Văn bản sắc nét" / "Video mượt"; while sharing, red border `data-tone="sharing"` and "Dừng chia sẻ"; the disabled button names the room reason only when `inZone` is false), "Ping bản đồ" (pressed while armed; disabled with the same room reason when it cannot ping; in "Thêm" on phones), the focus session control (a rhythm menu Tự do / 25/5 / 50/10 on "Bắt đầu tập trung", then a clock that counts up or counts down by phase with "Dừng"; an icon in the right group on phones), the remaining "Sắp có" buttons, Chat and Người toggles with the unread badge, "Thêm" menu. 48 high with 36 buttons on desktop, 56 and 44 on phones. |
| `device-settings-dialog.tsx` | Dialog from "Thêm" and the arrow beside mic and camera; see "Device settings". |
| `side-panel.tsx`, `side-panel-state.ts`, `use-side-panel.ts` | The right panel (one of Chat, Người, Tủ tài liệu or Bản ghi, closed by default; a bottom sheet below 768). Escape closes it and focuses the map. |
| `use-chat-unread.ts` | Counts `chat:message` from other people while Chat is closed. |
| `connection-notice.tsx`, `door-notice.tsx`, `media-error-notice.tsx` | Connection band; locked-door and own-knock cards; one short line for a microphone, camera, speaker or screen sharing error (screen icon for screen sharing, mic icon otherwise). The knock card for people inside is `../knock-card.tsx`. |
| `network-hint.tsx` | `NetworkHint`: renders nothing; when `useMedia().network` turns `poor` it shows the toast "Mạng đang yếu. Chuyển sang Tiết kiệm?" whose button sets `videoSend` to `saver`. It never switches by itself and stays quiet when `saver` is already chosen. |
| `overlay-card.tsx`, `overlay-card.module.css` | The card shared by the whiteboard, note and video meeting overlays: surface, 56 high top bar with the title, the overlay's own actions and the close button; focuses itself when it opens. |
| `collab-presence.tsx`, `collab-presence.module.css` | `CollabPresence`: the people editing, the "Chỉ xem" badge and the save state in the top bar of the whiteboard and note overlays. |
| `character-reminder.tsx` | `CharacterReminder`: a small card, 10 minutes after entering, for a user who has not created a character (L1). Closing it lasts for this visit. |
| `use-hud-hidden.ts` | Whether the HUD is hidden (stored per device); `HudFrame` hides every cluster except the dock, panel and notices. |

## Notes

- Everything media comes from `useMedia()` (`lib/media/README.md`); nothing here imports `lib/media` internals. The own tile shows the profile photo because the contract has no way to draw your own camera.
- "Thử lại" on the video error tile calls `useMedia().retry()` to reconnect the active media room.
- Controls that have no backend or media support yet are disabled and wrapped in `Soon` ("Sắp có").
- The recordings list unmounts when closed. The other views stay mounted while closed (`hidden`) so the chat draft and the member search survive closing it.
- The collision item in the space menu exists only when `NODE_ENV !== "production"` (`useCollisionDebug`).

## Device settings

Stored in `deviceSettingsStore` (key `xom:device-settings`) through `useDeviceSettings`. The media layer applies camera, microphone and speaker ids, the volume, `videoSend` and `videoReceive` (`data_saver`, shown as "Tiết kiệm", and `audio_only`). "Cao" of the outgoing quality shows only while `useMedia().network` is `good` (or when it is already chosen), through `SendQualityControl`. Background blur and the screen share mode are disabled with "Sắp có" until the layer applies them.

## Testing

`apps/web/test/space-hud.test.tsx` renders the dock, strip, notices, room chip, side panel and knock card to static markup (with a `MediaContext.Provider`), checks the pure panel rules, and reads the module CSS for the spec values (tokens, blur, fallback, click-through, 360, 320, 48 and 56 dock, 160 by 100 tiles).

## Video grid overlay (S11b)

`video-grid-overlay.tsx` is the video meeting screen opened from "Xem lưới" on the strip. `hud-frame.tsx` gives it an `overlay` slot that follows the side panel, and the strip is not rendered while it is open. The layout rules (columns, pages of nine, speaker pinned to the first page, spotlight choice, which share to enlarge, strip tiles) are pure functions in `lib/media/video-grid.ts`; `shareUserId` is the share that was clicked, and without it the first active share is shown. Tiles are the same `VideoTile` as the strip, sized by the grid cell. While open it calls `useMedia().setVisibleVideoUsers` with the people shown (the current page, or the spotlight main and side tiles, without self) so video of everyone else is not subscribed; it sets `null` on close.
`change-position-dialog.tsx` is `ChangePositionDialog`: confirm dialog "Đổi vị trí" (props `onConfirm`, `disabled`, `waiting`). The dock shows the menu item when it gets `onChangePosition`; the page sends `avatar:unstuck`, keeps the dialog open while the server processes it, closes on ack and shows rejections in the dialog.
