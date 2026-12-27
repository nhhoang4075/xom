# 11 · Screens and flows

> The list of Xóm's screens, layouts, states and user flows. Components and tokens are in [`10-ui.md`](10-ui.md); preview: [`design/ui-preview.html`](../design/ui-preview.html).
> Feature codes `F-…` per [`01-product.md`](01-product.md). Setting keys and defaults per [`02-domain.md`](02-domain.md) §6.
> Inside a xóm use `/s/:spaceId` (a slug exists only from space level 3; for a xóm with a slug, `xom.app/<slug>` redirects to `/s/:spaceId`, see `_decisions.md`).
> Paths (routes) are proposed, following PRD v1 and renamed per the glossary (for example "phòng chờ" (waiting room) → **kiểm tra thiết bị** (device check)).

## Radio (F-GAM-10)

Interacting opens “Radio” with a coffee icon, “Đang phát” while playing, track, timeline, personal volume, repeat menu, play/stop and next. Only Owner/Admin can click or drag the timeline with a hover timestamp or seek by five seconds with arrows. Members see progress. Click a track or activate it with Enter or Space to play it for everyone. Dragging or opening its menu does not select it. Keep the bundled track locked against edits but playable. Owner/Admin have “Thêm bài”, ordering, confirmed removal and “Đĩa nhạc”. Use app menus in both themes.

The disc shop plays the preview for unowned discs and the full recording for discs owned by the xóm. Prefer AAC when supported and fall back to MP3. Shop playback is local and stops on leaving the shop. Owner/Admin can choose “Thêm vào Radio” on an owned disc, then select the track in Radio for synchronized playback. Show “Đã có trong Radio” while listed. Confirm “Gỡ khỏi Radio” without losing ownership.

## 1. Screen map

| # | Screen | Route (proposed) | Who gets in | Features | Mobile web |
|---|---|---|---|---|---|
| S1 | Landing | `/` | Anyone | F-ACC-02, F-SOC-08 | Full |
| S2 | Sign in / sign up | `/login`, `/signup` | Guests | F-ACC-01 | Full |
| S3 | Getting started (create character + short profile) | `/onboarding` | New users | F-WLD-17, F-SOC-01 | Full |
| S4 | Feed | `/home` | Users | F-SOC-02, F-SOC-03, F-SOC-04, F-CAL-03 | Full |
| S5 | Profile | `/u/:handle` | Anyone can view (per privacy) | F-SOC-01, F-SOC-02, F-GAM-04 | Full |
| S6 | Explore xóms | `/spaces` | Users | F-SOC-07, F-SOC-08, F-SOC-02 | Full |
| S7 | Create a xóm (pick a template) | `/spaces/new` | Users | F-ADM-01 | Full |
| S8 | Invite | `/invite/:code` | Anyone with the link | F-ADM-03 | Full |
| S9 | Device check | `/s/:spaceId/prejoin` | Members, invited guests | F-MED-03, F-MED-04, F-ACC-09 | Full |
| S10 | **Inside a xóm** | `/s/:spaceId` | Members, guests | F-WLD-*, F-MED-*, F-CHT-*, F-FIL-*, F-FOC-*, F-ECO-*, F-GAM-* | Reduced (§4) |
| S11 | Whiteboard / note (overlay) | `/s/:spaceId?board=:id` or `?note=:id` | People in a room that has the item | F-COL-01, F-COL-02, F-COL-03 | View only |
| S11b | Video meeting (video grid overlay) | overlay on `/s/:spaceId`, no route of its own | People connected to a room or to people nearby | F-MED-* | Full |
| S12 | Event (view) | panel inside the xóm + `/s/:spaceId/meetups/:meetupId` | Members | F-CAL-01, F-CAL-03, F-CAL-05, F-CAL-06 | Full |
| S13 | Create / edit event | dialog inside the xóm | Members (depending on permission) | F-CAL-01, F-CAL-02, F-CAL-05, F-CAL-08 | Full |
| S14 | Xóm administration | `/s/:spaceId/admin` | Owner, admins | F-ADM-02…08, F-WLD-06 | View + simple actions |
| S15 | Map editor (P1) | `/s/:spaceId/edit` | Owner, admins | F-WLD-14 | No |
| S16 | Recap | `/recaps/:sourceKind/:sourceId` (not posted: composer from the draft; posted: the recap post) | Participants; public once posted | F-SOC-05, F-SOC-06, F-COL-04 | Full |
| S17 | Notifications | `/notifications` | Users | F-NTF-01, F-NTF-02 | Full |
| S18 | Settings | `/settings/*` | Users | F-ACC-03…11 | Full |
| S19 | Look (my items) | `/me/look` | Users | F-WLD-17, F-ECO-07 | Full |
| S20 | Errors and system states | `not-found`, errors | | | Full |

Common frame of pages outside a xóm (S4–S8, S12, S14, S16–S19): a floating top bar (Xóm logo · Bảng tin (Feed) · Khám phá (Explore) · quick search box ⌘K · theme switch (Sáng / Tối / Hệ thống (Light / Dark / System)) · notifications · profile photo), content at most 1120 px, `bg` background, cards in trays. On the left of the feed is the list of **xóm của tôi** (my xóms) (pinned to the top per the in-xóm setting).

## 2. Screen details

### S1 · Landing

- **Purpose**: understand Xóm in 10 seconds, try it without an account.
- **Components**: floating bar; large heading ("Một góc chung cho cả nhóm" (A shared corner for the whole group) (proposed)) + serif lead paragraph; buttons "Thử ngay với tư cách khách" (Try now as a guest) (accent) + "Tạo xóm" (Create a xóm) (secondary); an animation of a real map with characters walking around; 3 cards in a tray: walk up and talk · work together on the whiteboard · build the xóm together with Xu; list of busy public xóms (card: map thumbnail, name, number of people online).
- **States**: no busy public xóm → hide the section, do not show it empty.

### S2 · Sign in / sign up

- A card in the middle of the screen, width 400: "Tiếp tục với Google" (Continue with Google) (secondary), divider "hoặc" (or), email field + "Gửi link đăng nhập" (Send sign-in link) (primary). Turnstile runs hidden on sign-up.
- **States**: link sent ("Mở email để đăng nhập" (Open your email to sign in), the send button counting down "Gửi lại sau 60 giây" (Resend after sixty seconds)); email error ("Email không hợp lệ" (Invalid email)); Turnstile failure ("Xác minh thất bại" (Verification failed) with the button "Thử lại" (Try again)).
- **Opening the link in the email** (`/auth/verify?token=`): the page does not send the token by itself. Only when the user presses "Đăng nhập vào Xóm" (Sign in to Xóm) does the web call `POST /auth/email/verify`. Reason: mail scanners of corporate email often open links first, and sending automatically would use up the link.
- **After getting in**: a toast shows the email just signed in ("Đã đăng nhập: lan@ex.vn" with the action "Đăng xuất" (Signed in: lan@ex.vn, Sign out)). This is a layer against login CSRF (an attacker sends their own link so the victim ends up in the wrong account). The link is not bound to the browser that requested it, because requesting on a computer and then opening the mail on a phone is a common way of use.

### S3 · Getting started (onboarding)

Three steps, with a progress bar, step 3 can be skipped:

| Step | Content |
|---|---|
| 1. Name | Display name, username (`@an`, duplicate check as you type) |
| 2. Character | Large character preview in the middle, rotates in 4 directions; on the right tabs by layer (skin, eyes, hair, top, bottom, shoes, accessories), each layer a grid of options; button "Ngẫu nhiên" (Random) |
| 3. Profile photo | Upload a photo or use the character portrait |

End: if coming from an invite → go straight to the **device check** of that xóm; if not → the feed with cards "Tạo xóm đầu tiên" (Create your first xóm) / "Khám phá xóm" (Explore xóms).

### S4 · Feed

```
┌ Xóm   Bảng tin  Khám phá        [ Tìm… ⌘K ]          🔔3  (ảnh) ┐
├──────────────┬────────────────────────────────┬──────────────────┤
│ XÓM CỦA TÔI  │ [Có 3 bài mới]                 │ ĐANG ONLINE      │
│ ● Nhóm CTDL 5│ ┌ Hà · Nhóm CTDL · 2 giờ trước ┐│ (ả) Minh · Nhóm  │
│ ● CLB Lập..12│ │ Tóm tắt tụ họp               ││   CTDL, Phòng A  │
│ ○ Nhà chung  │ │ 1 giờ 50 · 5 người · 2 ghi chú││ (ả) Vy · CLB ... │
│ + Tạo xóm    │ │ [ảnh bảng trắng]             ││                  │
│              │ │ ❤ 12   💬 4                  ││ SỰ KIỆN SẮP TỚI  │
│              │ └──────────────────────────────┘│ T5 20:00 Workshop│
│              │ ┌ Vy · CLB Lập trình · hôm qua ┐│ Git · Sân khấu   │
│              │ │ Sự kiện: Workshop Git ...    ││ [Tham gia]       │
└──────────────┴────────────────────────────────┴──────────────────┘
```

- **Components**: post composer (text + photos); `text` and `recap` posts; a "Có n bài mới" (There are n new posts) bar (does not insert and push content by itself); right column: friends who are online and which xóm they are in (click → enter that xóm), upcoming events with quick reply.
- **States**: empty ("Theo dõi bạn bè hoặc một xóm để thấy bài ở đây" (Follow friends or a xóm to see posts here) + "Khám phá xóm" (Explore xóms)); no xóm in the left column: "Chưa có xóm" (No xóm yet) with the same "+ Tạo xóm" (Create a xóm) row as when there are xóms; loading: 3 skeleton cards; error: error card + "Thử lại" (Retry); no more posts: "Bạn đã xem hết" (You have seen everything).
- **Responsive**: < 1024 the right column is hidden (becomes a horizontal section at the top); < 768 the left column becomes a drawer.

### S5 · Profile

Photo 96, name, `@handle`, bio, affiliation, skills, level + XP bar, streak (flame + number of days), buttons "Theo dõi" (Follow) and "Bạn bè" (Friends); status line "Đang ở Nhóm CTDL · Phòng họp A" (In Nhóm CTDL · meeting room) (per privacy settings). Tabs: Bài đăng (Posts) · Xóm (Xóms) · Bộ sưu tập (Owned items). The whole character (head to toe, no frame) stands at the right side of the header card; on another person's profile the "Theo dõi" and "Bạn bè" buttons sit under the counts. Does **not** show a ranking of total focus hours.

The profile has no message button: a DM starts only inside a xóm (the "Trực tiếp" channel).

### S6 · Explore xóms

Search box + filters (space template, crowded, has events this week); grid of xóm cards: map thumbnail, name, description, number of members, number online, space stars, space level, buttons "Theo dõi" (Follow, after v1), "Vào xem" (Take a look) (enters as a guest if the xóm is public) and "Tham gia" (Join, shown to a non-member of an `open` xóm; for an `approval` xóm the button is "Xin tham gia" (Ask to join); while the request is pending the card shows "Đang chờ duyệt" (Waiting for approval), "đã gửi N ngày trước" (sent N days ago) and "Huỷ yêu cầu" (Cancel the request); a member sees "Vào xóm"). A non-member who opens the link of a public or unlisted xóm gets the same choice, with "Tham gia xóm" for an `open` one. Empty search: "Không có xóm nào khớp. Thử từ khác hoặc tạo xóm mới" (No xóm matches. Try another word or create a new xóm).

### S7 · Create a xóm

| Step | Content |
|---|---|
| 1. Pick a space template | Show only Văn phòng nhóm (Team office) and Nhà CLB (Club house) with a map preview for the available template (per `12-world.md` §8), each card states "hợp với" (suits) and the list of rooms |
| 2. Information | Xóm name, description, visibility (public / unlisted / private) |
| 3. Invite | Invite link (copy), invite by `@handle`, can be skipped |

Done → device check → enter the xóm, toast "Xóm đã sẵn sàng" (Your xóm is ready).

### S8 · Invite

Card: xóm name, map picture, inviter, number of members, "Vào xóm" (Enter xóm). Not signed in → sign up then come back. Expired link: "Lời mời đã hết hạn" (The invite has expired).

### S9 · Device check

```
┌──────────────────────────────────────────────────────────────┐
│  ← Nhóm CTDL                                                 │
│  ┌───────────────────────────┐   Sẵn sàng vào Nhóm CTDL?     │
│  │                           │   (ả)(ả)(ả) +2 đang trong xóm │
│  │      camera preview       │                               │
│  │        (16:10)            │   Camera   [FaceTime HD    ▾] │
│  │  ▁▃▅ mic                  │   Micro    [MacBook Air    ▾] │
│  └───────────────────────────┘   Loa      [Mặc định ▾][Thử] │
│   [🎤]  [📷]  [Làm mờ nền ◐]    Làm mờ nền       ( ●)        │
│                                  Chỉ trên thiết bị này       │
│                                                              │
│                                  [      Vào xóm       ]      │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

- **Components**: camera preview (mirrored self-view), mic level bar, camera/mic/speaker selection, speaker test button, background blur / background image (C4), who is in the xóm, button "Vào xóm" (Enter xóm).
- **States**: permission not yet granted ("Xóm cần quyền dùng camera và micro" (Xóm needs permission to use the camera and microphone) + per-browser instructions); permission blocked; no device (can only chat/listen); weak machine (background blur off, text "Máy này chưa đủ mạnh cho làm mờ nền" (This machine is not powerful enough for background blur)); camera in use by another application.
- Every choice here is a **device setting**, label "Chỉ trên thiết bị này" (Only on this device). Next time on the same machine: remember the choices, this screen can be skipped when the device setting `skipPrejoin` is on (changed in device settings, not on this screen).
- **Goal**: from clicking the link to standing in the xóm < 30 seconds (flow L1).

### S10 · Inside a xóm

The Phaser map covers the whole screen; the HUD is floating cards 16 px from the edges. Default (desktop 1280×800, all panels closed):

```
┌──────────────────────────────────────────────────────────────────────────────┐
│┌Nhóm CTDL ▾ ★★★ · Cấp 2┐   ┌(v)┐┌(v)┐┌(v)┐┌+2┐            ┌🪙 1.240┐ 🔔 (ả)│
││Quỹ xóm 3.420 Xu       │   └───┘└───┘└───┘└──┘            └────────┘       │
│└───────────────────────┘                                                    │
│┌Phòng họp A             ┐                                                   │
││5 người · 🔒 Khoá phòng  │                                                   │
││◔ Tập trung 18:24 · 25/5 │          (map, own character in middle)           │
│└────────────────────────┘                                                   │
│                                                                              │
│┌ minimap ────┐                                                               │
││  ▪ ·  ▫     │                                                               │
││ [−][+][⤢]   │  ┌🎤 📷 🖥 😀 │ ◔ Bắt đầu tập trung │ 💬 👥 🗄 📅 🛒 ⋯┐          │
│└─────────────┘  └──────────────────────────────────────────────────┘          │
└──────────────────────────────────────────────────────────────────────────────┘
```

When a panel opens (for example chat), the panel is a floating card on the right, width 360, as tall as from below the top bar to above the dock; the video strip and the game camera shift left so your own character is not covered.

| Region | Position | Content | Notes |
|---|---|---|---|
| Xóm card | Top left | Xóm name (menu: invite, settings in this xóm, xóm administration, leave xóm), space stars, space level, xóm fund | Click the fund → xóm fund panel |
| Room chip | Below the xóm card | Room name, room lock, shared rhythm, "Đang có lịch: …" (Scheduled now: …) | Outside rooms: "Sảnh" (Lobby) |
| Video strip | Top middle | 160×100 video tiles of connected people (nearby or same room), at most 6 tiles + "+n"; button "Xem lưới" (View grid) | You are always the first tile (the same size as the others, can be hidden) |
| Wallet and notifications | Top right | Xu wallet chip, theme switch, bell, profile photo (menu: profile, look, status, settings, sign out) | "+5 Xu" flies out of the wallet chip |
| Minimap | Bottom left | View frame, dots for you/friends/rooms in a meeting, − + | Hidden with the rest of the HUD (key H or "Ẩn giao diện" in the dock menu) |
| Dock | Bottom middle | Mic, camera, screen share, emote, "Ping bản đồ" (disabled outside a room; in "Thêm" on phones) · focus · chat, people, document cabinet, calendar, shop, "Thêm" (More) (xóm fund, edit items, device settings) | Unread badge on the chat icon |
| Right panel | Right | One of: Chat · Người (People) · Tủ tài liệu (Document cabinet) · Lịch (Calendar) · Cửa hàng (Shop) · Quỹ xóm (Xóm fund) · Ví (Wallet) | |
| Overlay | Full screen | Whiteboard, note, video grid view (S11b), enlarged screen share | For the whiteboard and the note the video strip shrinks into a column in the right corner; while the video grid is open the strip is hidden, because the grid replaces it |

**By zoom level** (`12-world.md` §3.1): near: full HUD; mid: video strip unchanged, video tiles on the map become speaking dots; overview: HUD unchanged, the map shows room labels "🎥 4", padlocks, event signs; the button "Về chỗ tôi" (Back to me) replaces "Xem toàn cảnh" (Overview).

**Panels and features inside a xóm:**

| Panel / feature | Main content | Special states |
|---|---|---|
| **Chat** (F-CHT-01…06) | Channel picker: Phòng (Room) · Xóm (Whole xóm) · Trực tiếp (Direct messages). Hide the channel picker inside a direct conversation and use the panel header back button to return to the direct message list. Message list, composer (Enter sends, Shift+Enter new line), attach files (saved into the document cabinet, folder "Từ chat" (From chat)) | Outside a room: the Room channel is off. Entering a room: shows the 50 latest messages within 24 hours, divider "Tin trước khi bạn vào" (Messages before you joined). Quiet room: the composer says "Phòng yên lặng: chỉ chat" (Quiet room: chat only) |
| **Người** (People) (F-WLD-15, F-ECO-08, F-MED-12, F-ADM-05) | Grouped by where they are: meeting room (5), lobby (3), not in the xóm. Each row: photo, name, status, role, actions (Đi tới (Go to), Nhắn tin (Message), Cảm ơn (Thank), Theo dõi (Follow); show Tắt mic (Mute) only when the viewer may mute that person; admins: Mời ra (Remove)) as icon buttons with a tooltip, on one line | Search by name. Guests have the label "Khách" (Guest) |
| **Tủ tài liệu** (Document cabinet) (F-FIL-01, F-FIL-04) | Folders (Từ chat (From chat), …), document list, search by name, "Tải lên" (Upload), capacity as a bar with "320 MB / 1 GB" under it. Opened from the dock or by pressing E at the cabinet (in `team_office` also at the meeting room A bookshelf). Pressing a file opens a preview: images and PDF as they are, other types as plain text | Drag and drop files into the panel. Too large: "Tệp lớn hơn 25 MB" (File larger than the limit) |
| **Lịch** (Calendar) (F-CAL-01, F-CAL-07) | The weekly list by day opens by default. Switch to a Monday-first month grid with event markers, select a date to list its events and prefill it when creating an event. Show the date range alone in weekly navigation. The event view copies a direct link to the event; the link opens from chat. "Tạo sự kiện" (Create event); `.ics` link | Empty: "Chưa có sự kiện nào tuần này" (No events this week) |
| **Phiên tập trung + nhịp chung** (Focus session + shared rhythm) (F-FOC-01…04) | Dock button "Bắt đầu tập trung" (Start focusing) → choose a rhythm (Tự do (Free) · 25/5 · 50/10). In a room with a shared rhythm: chip "Nhịp 50/10" (Rhythm 50/10) + "Nhập nhịp" (Join rhythm) | Check-in at ~60 minutes: small card "Vẫn đang tập trung chứ?" (Still focusing?) + "Có" (Yes). End: "Phiên tập trung: 1 giờ 15 phút · +15 Xu" (Session length · Xu earned; the new tree in the garden is added when trees exist) |
| **Ví** (Wallet) (F-ECO-01, F-ECO-02) | Balance, level + XP, 10 latest ledger lines, "Góp vào quỹ xóm" (Contribute to the xóm fund) | |
| **Cửa hàng** (Shop) (F-ECO-04, F-ECO-07) | Tabs: Đồ vật (Items) (bought with the fund) · Đồ mặc (Wearables) (bought with the wallet). Filter: functional / decoration. Item card: picture, name, function, price | Not enough Xu: button disabled + "Thiếu 120 Xu" (Short of Xu). Item > 500 Xu from the fund: "Mở bình chọn" (Open a vote) |
| **Quỹ xóm** (Xóm fund) (F-ECO-03, F-ECO-05, F-ECO-06, F-GAM-01, F-GAM-03) | Balance, space level + progress to the next level, **fund ledger** (who contributed, who bought what, public to members), open votes, construction projects being contributed to | |
| **Chỉnh đồ vật** (Edit items) (F-ECO-04, F-ECO-09) | Edit mode: the tile grid shows faintly, drag items, rotate, put away into storage; valid placement tiles green, invalid red; "Xong" (Done) | Only people with permission. Top bar: "Đang chỉnh đồ vật · Đã sử dụng 14/24" (Editing items · placement slots used); storage opens as the side panel "Kho đồ" (Storage) |
| **Xin vào** (Ask to enter) (outsider, F-WLD-08) | Walking to the door of a locked room: card "Phòng họp A đang khoá" (The meeting room is locked) + "Xin vào" (Ask to enter); waiting: 60-second countdown bar + "Huỷ" (Cancel); declined / timed out: "Chưa ai mở cửa. Thử lại sau hoặc nhắn tin" (Nobody has opened yet. Try again later or send a message) | |
| **Xin vào** (Ask to enter) (person in the room, F-WLD-08) | Floating card top middle: "An muốn vào Phòng họp A" (An wants to enter the meeting room) · Chấp nhận / Từ chối (Accept / Decline), 60-second countdown | Several people are merged. Whoever answers first, the card disappears for everyone |
| **Khoá phòng** (Lock room) (F-WLD-07) | Room chip: padlock icon button "Khoá phòng" (Lock room); after locking, toast "Đã khoá Phòng họp A" (Meeting room locked) | Opens by itself when the last person leaves. When someone inside stands at the door of a locked room, show a card with only the padlock icon and the button "Mở khoá" (Unlock), no visible text; the card's accessible name is "Phòng đang khoá. Mở khoá để ra" (The room is locked. Unlock it to leave). Owner/Admin ask to enter like everyone else |
| **Cài đặt thiết bị** (Device settings) (dialog from dock "Thêm" (More), F-MED-06, F-ACC-09) | Camera, microphone, speaker; background blur; Chất lượng gửi đi (Outgoing quality): Tự động · Tiết kiệm · Chuẩn · Cao (Auto · Saver · Standard · High); Chất lượng nhận về (Incoming quality): Tự động · Tiết kiệm · Chỉ âm thanh (Auto · Saver · Audio only); Chia sẻ màn hình (Screen share): Văn bản sắc nét · Video mượt (Sharp text · Smooth video); volume | Label at the top of the dialog: "Chỉ trên thiết bị này" (Only on this device). "Cao" (High) shows only when the network is good enough, with a warning that it costs battery and data. Weak network: toast "Mạng đang yếu. Chuyển sang Tiết kiệm?" (The network is weak. Switch to Saver?) (does not switch by itself) |
| **Chia sẻ màn hình** (Screen share) (F-MED-05, F-MED-07) | Choose mode Ưu tiên độ nét / Ưu tiên độ mượt (Prioritise sharpness / Prioritise smoothness; each with an icon) → the browser picks the window. Viewers: a large share tile in the video strip, click to enlarge into the overlay | While sharing: thin red border around the button + "Dừng chia sẻ" (Stop sharing). With a projector: also shown on the room wall |
| **Biểu cảm** (Emotes) (F-WLD-12) | Board of 6 emotes (keys 1–6) | |
| **Thông báo trong xóm** (In-xóm notifications) (F-NTF-01, F-WLD-11) | Toasts: someone entered the room (can be turned off), event reminder "Workshop Git bắt đầu sau 10 phút · Đi tới" (The Git workshop starts soon · Go to), new area opened (fireworks on the map + toast) | |

**S10 states:**

| State | Display |
|---|---|
| Loading | A `bg` cover with the xóm name + map loading progress bar (one status line: "Đang kết nối…" (Connecting…) while the connection opens, then "Đang tải bản đồ…" (Loading map…)); the HUD fades in when done |
| Connection lost | A band on top in `warning-soft`: "Mất kết nối. Đang thử lại…" (Connection lost. Retrying…); other people's characters dim; reconnects by itself within 10 seconds |
| Media error | Video tile "Không nối được video" (Could not connect video) + "Thử lại" (Retry); walking and chat still work. The retry action reconnects the active media room. |
| Xóm full | "Nhóm CTDL đang đủ 50 người. Thử lại sau ít phút" (This xóm is at its people limit. Try again in a few minutes) |
| No permission | "Bạn chưa phải thành viên của xóm này" (You are not yet a member of this xóm) + "Xin tham gia" (Ask to join) (private xóm) |
| WebGL does not run | "Trình duyệt này không vẽ được bản đồ. Bật tăng tốc phần cứng hoặc dùng Chrome, Edge, Firefox, Safari mới" (This browser cannot draw the map. Turn on hardware acceleration or use a recent browser) |

### S11 · Whiteboard and note (overlay)

- Opens when pressing E next to a whiteboard item or a note board. A near-full-screen overlay (16 px from the edges, radius `xl`), the map blurred behind.
- Top bar: name ("Bảng trắng · Phòng họp A" (Whiteboard · meeting room) or "Ghi chú · Phòng họp B" (Note · meeting room)), photos of the people editing, "Đã lưu" (Saved), a close icon button (X, tooltip "Đóng" with the key Esc, no text label). The video strip shrinks into a column in the right corner, the dock stays (mic, camera). Next to a note the column never covers the text; on phones it sits in the bottom right corner.
- **Page picker** (whiteboard only, F-COL-07): a button in the top bar shows the name of the page on this board ("Chưa có trang" (No page) when none) and opens a popover "Trang" (Pages) with the count "n/30" and a "+" icon button ("Tạo trang mới" (New page)). One row per page: a status icon (filled dot "Đang dùng ở bảng này", lock and link "Đang bận" for another board, faint dot "Không gắn"; the full sentence is the tooltip), the name, "Đang bận" when another board has it (also its tooltip), and a "…" menu. Clicking the row of a page nobody has open shows it on this board ("Dùng ở bảng này"): Đổi tên (Rename), Tạo bản sao (Duplicate), Xoá (Delete, asks first in an app dialog, disabled while the page is in use). A guest or a view-only phone sees the list without the actions. Failures (409 limit or in use, 503 copy failed) show as an app toast in Vietnamese.
- The whiteboard uses the Excalidraw UI, themed from tokens; each person's cursor has a name and colour. Notes use Tiptap, text `lg`, at most 680 wide, with a formatting bar on top (hidden when view only). Each note board has one note.
- **States**: syncing; offline ("Đang làm ngoại tuyến, sẽ đồng bộ khi có mạng" (Working offline, will sync when back online)); view only (guests or phones).

### S11b · Video meeting (video grid overlay)

Design: `design/ui-screens.html`, section "Trong xóm", boards "S11b".

- Opens from "Xem lưới" (View grid) on the video strip. A near-full-screen overlay (16 px from the edges, radius `xl`), the map blurred behind, closed with a close icon button (X, tooltip "Đóng" with the key Esc, no text label). The video strip is hidden while it is open.
- Top bar: "Họp video · Phòng họp A" (Video meeting · meeting room), the number of people, an icon-only switch grid | spotlight (accessible names "Lưới" (Grid) and "Tâm điểm" (Spotlight)), the close icon button. The dock stays with mic, camera and screen share ("Sắp có" until screen share works).
- **Lưới** (Grid): every screen share (yours included) is a tile of its own, before the camera tiles; clicking it opens it in Tâm điểm. 16:10 tiles of one size (radius 16 px, 12 px with nine tiles), name bottom left (your own tile has the "Bạn" accent pill), mic-off icon, speaking border. Columns by the number of people: 1 one large tile; 2 side by side; 3 to 4 two by two; 5 to 6 three by two; up to 9 tiles (three by three) per page. With an odd number the last row is centred and the tiles keep the same size.
- More than 9 people: pages with "‹ 1/2 ›" in the top bar. The person who is speaking is always on the first page. People on other pages do not get their video subscribed. From 10 people the UI suggests Tâm điểm.
- **Tâm điểm** (Spotlight): the speaker (or, later, the shared screen) in one large tile, the others in a column on the right (at most four tiles and a "+n" block, with the same soft background and border as a tile). A column is used instead of shrinking the grid. Clicking a tile in the column makes that person the main tile (a pin), clicking the main tile removes the pin, and clicking a tile in the grid opens Tâm điểm with that person pinned. Without a pin the main tile follows the speaker.
- Phones: one large tile, swipe sideways to change person.
- **States**: you alone (only your own tile, no extra text); someone's camera off (photo on the tile colour); the room failed ("Không nối được video" with "Thử lại").

### S12 · Event (view)

Panel inside the xóm or a separate page: kind chip (meeting / work / fun / other), name, time, repetition, hosting room ("Đi tới" (Go to)), host, description, reply (Tham gia · Có thể · Không (Attending · Maybe · No)), list of replies, comments. Ongoing: label "Đang diễn ra" (Ongoing) + number of people present. Finished: minutes (note), attached documents (in the document cabinet), attendance list.

### S13 · Create / edit event

Dialog 560: name, kind (segmented with icons), date, start–end time, repeat (none / daily / weekly / custom), hosting room (chosen from the room list, shows schedule conflicts), reserve the room (switch), private (invitees only), description, turn on the shared rhythm automatically, open a note automatically as minutes. Button "Tạo sự kiện" (Create event). Time conflict error: "Phòng họp A đã có lịch 20:00–21:00" (The meeting room is already booked for that time).

### S14 · Xóm administration

A page with vertical tabs: Xóm (Xóm) (overview: member count, founding date, online statistics by hour, weekly gatherings, F-ADM-06; then name, description, visibility, how to join (open / needs approval), vanity link from level 3, delete the xóm) · Thành viên (Members) (table: photo, name, role, join date, latest activity; change role, remove, ban) · Yêu cầu tham gia (Join requests) (pending requests, newest first: photo, name, how long ago; Từ chối (Reject), Chấp nhận (Accept), waiting for the server) · Lời mời (Invites) (link, expiry, number of uses) · Phòng (Rooms) (room name, public/private, mode, allowed list; **only the owner and admins rename rooms**; room names do not change with events, an event only shows "Đang có lịch: …" (Scheduled now: …) on the room chip) · Kiểm duyệt (Moderation) (reports of posts, documents).

### S15 · Map editor (P1)

Full screen: map in the middle, left toolbar (select, place items, draw rooms, delete), right panel (room/item properties), top bar (Hoàn tác (Undo), Làm lại (Redo), "Xem trước" (Preview), "Lưu" (Save)). Phones not supported.

### S16 · Recap

A recap generated automatically after a gathering, an event, a long focus session; the user edits it before posting. Content: title, duration, participants, room, whiteboard picture, note link, documents; buttons "Đăng lên bảng tin" (Post to feed), "Tạo thẻ chia sẻ" (Create share card). Drafts are visible only to participants.

### S17 · Notifications

A list grouped by Hôm nay / Tuần này / Cũ hơn (Today / This week / Older); filters: Tất cả · Nhắc đến · Sự kiện · Xóm (All · Mentions · Events · Xóm). Each row: photo, sentence, time, unread dot, quick actions (Chấp nhận lời mời (Accept invite), Đi tới (Go to)). "Đánh dấu đã đọc hết" (Mark all as read). The bell in the top bar opens a short version with 8 entries.

The “Nhắc đến” filter includes only `mention` (including @all) and `comment_replied`. “Sự kiện” and “Xóm” retain their existing groups. Follows, post comments, post reactions, thanks and DMs appear only under “Tất cả”.

### S18 · Settings

Settings are split into **three tiers** (per `_decisions.md`). Each page states its scope with a label right under the title:

| Tier | Where in the UI | Scope label | Items |
|---|---|---|---|
| **Account settings** (F-ACC-03…07, 10, 11, F-SOC-01) | `/settings`: Tài khoản · Giao diện · Thông báo · Riêng tư · Tập trung · Hiển thị (Account · Appearance · Notifications · Privacy · Focus · Display) | "Áp dụng trên mọi thiết bị" (Applies on every device) | Profile form: display name, handle, bio, affiliation, skills; show the next eligible date when the handle was changed within the last 30 days. Email, sign-in, delete account, download my data; appearance Sáng/Tối/Hệ thống (Light/Dark/System), language, time zone, reduced motion (Bật / Tắt / Hệ thống); notifications by kind × channel (in-app, push, email) as a table of switches following the matrix in `02-domain.md` §6.4; privacy (who can send direct messages, who sees me online, show "đang tập trung" (focusing), appear in recaps); focus (default rhythm, answer check-ins via push notification, joining a shared rhythm: Hỏi mỗi lần / Luôn nhập / Không nhập (Ask every time / Always join / Never join)); display (chat bubbles, names on the map at mid level: Hiển thị / Không hiện (Show / Hide)) |
| **Settings in a xóm** (F-ACC-08) | `/settings` tab "Xóm" (list of xóms, each row with its switches) | "Chỉ trong xóm này" (Only in this xóm) | Mute this xóm's notifications (still receives requests to enter while in a room and reminders of events you attend), mute whole-xóm chat notifications, pin the xóm to the top (at most 5) |
| **Device settings** (F-ACC-09, F-MED-06) | `/settings` tab "Thiết bị" (Device), the device settings dialog inside a xóm, device check | "Chỉ trên thiết bị này" (Only on this device) + computer icon | Camera, microphone, speaker, mirrored self-view, background blur / background image, noise filter, mic/camera on when entering, skip device check, outgoing/incoming quality, screen share mode, volume (overall, radio, effects), last zoom level and panel layout |

```
┌ Cài đặt ────────────────────────────────────────────────────────┐
│ TÀI KHOẢN          │  Thiết bị                                  │
│  Tài khoản         │  🖥 Chỉ trên thiết bị này. Máy khác của bạn │
│  Giao diện         │     giữ cài đặt riêng.                     │
│  Thông báo         │  ┌───────────────────────────────────────┐ │
│  Riêng tư          │  │ Camera        [FaceTime HD        ▾] │ │
│  Tập trung         │  │ Micro         [MacBook Air        ▾] │ │
│  Hiển thị          │  │ Làm mờ nền                      (●) │ │
│ XÓM                │  │ Chất lượng gửi đi [Tự động|Tiết kiệm|│ │
│  Xóm của tôi       │  │                    Chuẩn|Cao]        │ │
│ THIẾT BỊ NÀY       │  │ Chất lượng nhận về [Tự động|Tiết kiệm│ │
│  Thiết bị          │  │                 dữ liệu|Chỉ âm thanh]│ │
│                    │  └───────────────────────────────────────┘ │
└────────────────────┴────────────────────────────────────────────┘
```

The left column groups items by tier with the eyebrows "TÀI KHOẢN" (ACCOUNT) / "XÓM" (XÓM) / "THIẾT BỊ NÀY" (THIS DEVICE) so users understand where a change goes. Account settings save as soon as changed (toast "Đã lưu" (Saved)); device settings are saved in the browser, with no toast.

### S19 · Look (my items)

Like onboarding step 2, plus: tab "Đã sở hữu" (Owned) (free and owned `wearable` items), tab "Cửa hàng" (Shop) (Xu price, try on the character before buying), wallet balance in the corner of the `/me/look` page. Buying: confirmation dialog "Bạn đồng ý bỏ ra 80 Xu?" (Buy the beanie at this price?).

| Part | Content | States |
|---|---|---|
| Balance | Chip with the personal Xu balance (`GET /me/wallets`) next to the title, e.g. "1.240 Xu". Not shown in the in-space shop, where the preview stays in place and only the tabs below it scroll | Updates after a purchase without reloading |
| Tab Đã sở hữu (Owned) | Layers Tông da · Tóc · Trang phục; free styles plus the paid styles the user owns (bought or granted), retired ones included | Bald head ("Không tóc") here |
| Tab Cửa hàng (Shop) | Layers Tóc · Trang phục; paid styles, not retired; each choice shows its price, and one the user owns stays listed marked "Đã mua" (Bought) instead. Picking a choice tries it on the preview, in any of its colours (one purchase unlocks every colour) | Empty: "Chưa có đồ nào" |
| Actions | "Hoàn tác" · "Lưu diện mạo" | While the preview wears a style the user does not own: "Lưu diện mạo" is replaced by "Mua 80 Xu" (Buy for 80 Xu); balance too small: that button is disabled and reads "Thiếu 20 Xu" (Short of Xu) |
| Confirmation | Title "Bạn đồng ý bỏ ra 80 Xu?", text "Còn 1.160 Xu. Không hoàn lại." (Xu left, no refund), buttons "Để sau" (Later) · "Mua" (Buy) | Waits for the server ("Đang lưu…", spec/10 §6.3), one `Idempotency-Key` per confirmation; success: toast "Đã mua Mũ len", the style appears in Đã sở hữu, is marked "Đã mua" in Cửa hàng and stays on the preview |

Labels stay short: no hint lines explaining the tabs or try-on (project owner, 13/12/2026, see `_decisions.md`).

### S20 · Errors and system states

404 ("Không tìm thấy trang này" (Page not found) + back to the feed), 500 ("Xóm đang gặp sự cố" (Xóm is having a problem) with the button "Thử lại" (Try again)), maintenance, unsupported browser. Illustration: an empty corner of the map with the mascot.

## 3. Main flows

### L1 · First time entering a xóm (goal < 30 seconds from the invite link) · F-ADM-03, F-ACC-01, F-MED-03

| Step | User | System | Time |
|---|---|---|---|
| 1 | Clicks the invite link | Invite page; no account → "Tiếp tục với Google" (Continue with Google) | 0–5 s |
| 2 | Picks a Google account | Creates the user, name taken from Google, random character | 5–12 s |
| 3 | (Skips character creation: "Để sau" (Later)) | Goes straight to the device check; the browser asks for camera/mic permission | 12–20 s |
| 4 | "Vào xóm" (Enter xóm) | Map loads in parallel from step 3; appears in the lobby; toast "Chào An. Đi lại bằng WASD hoặc bấm vào bản đồ" (Hi An. Move with WASD or click on the map) | 20–28 s |
| 5 | | One-time hint: arrows pointing to the document cabinet and the nearest person | |

Rule: full onboarding is not required before entering; remind to create a character after 10 minutes in a xóm (small card, can be closed).

### L2 · Entering a locked room → asking to enter · F-WLD-07, F-WLD-08

1. An walks to the door of the meeting room (padlock sign on the door). World blocks at the boundary.
2. The HUD shows the card "Phòng họp A đang khoá · 5 người" (The meeting room is locked · people inside) + "Xin vào" (Ask to enter).
3. Pressing "Xin vào" (Ask to enter) → the card changes to "Đang chờ người trong phòng trả lời…" (Waiting for someone in the room to answer…) + 60-second bar + "Huỷ" (Cancel).
4. People in the room see the request-to-enter card (soft sound cue). Hà presses "Chấp nhận" (Accept) → the card disappears for everyone.
5. An gets the toast "Hà đã cho bạn vào" (Hà let you in), the boundary opens for An, An steps in, hears and sees the whole room.
6. Branch: declined or the 60 seconds run out → "Chưa ai mở cửa" (Nobody has opened yet) + "Nhắn tin cho phòng" (Message the room) (opens a direct chat with the host if there is an event).

### L3 · Meeting each other (walking close) · F-MED-01, F-WLD-10

1. An walks in the lobby, Minh is less than 3 tiles away.
2. Within ≤ 1 second Minh's video tile appears in the video strip (slides in over 200 ms), audio fades up.
3. Moving farther than 3.6 tiles: the video tile fades and withdraws; no dialog of any kind.
4. At mid/overview zoom: no tile in the video strip for people out of range; audio still follows character positions.

### L4 · Create an event → reminder → "Đi tới" (Go to) · F-CAL-01, F-CAL-03, F-CAL-04, F-WLD-15

1. Vy opens the calendar (panel, or pressing E at the lobby calendar board) → "Tạo sự kiện" (Create event) → fills it in (S13) → "Tạo sự kiện" (Create event).
2. Members get a notification; reply Tham gia/Có thể/Không (Attending/Maybe/No) from the notification, the feed or the calendar panel.
3. 10 minutes before: push notification + toast inside the xóm "Workshop Git bắt đầu sau 10 phút · Sân khấu" (The Git workshop starts soon · the stage) + "Đi tới" (Go to).
4. Pressing "Đi tới" (Go to): the character walks to the room by itself (the path shows as faint dots on the map, pressing any movement key cancels). Outside the xóm: opens the xóm (through device check if needed) then walks by itself.
5. While it happens: event sign on the map, room chip "Đang có lịch: Workshop Git" (Scheduled now: the Git workshop); the shared rhythm and the minutes note turn on by themselves if chosen.
6. After: draft recap for the host (S16).

### L5 · Uploading a document to the cabinet · F-FIL-01

1. Press E at the cabinet (in `team_office` also at the meeting room A bookshelf), or "Tủ tài liệu" in the dock → the Tủ tài liệu panel opens.
2. Drag a file into the panel (or "Tải lên" (Upload)) → the document row has a progress bar.
3. Done: the document appears in the list and the capacity bar grows.
4. Errors: wrong file type ("Xóm nhận PDF, ảnh, Word, PowerPoint, Excel, văn bản, zip" (Xóm accepts these file types)), too large, the xóm's capacity is used up.
5. Later: 3 other people open it within 7 days → "+5 Xu · tài liệu được chia sẻ" (Xu earned · document shared) at the wallet chip.

### L6 · Buying an item with the fund (with a vote) · F-ECO-04, F-ECO-05, F-ECO-06

1. Hà (admin) opens the shop → tab Đồ vật (Items) → projector 300 Xu → "Mua bằng quỹ" (Buy with fund) → confirmation dialog → item edit mode to place it → "Xong" (Done). The fund ledger records "Hà mua Máy chiếu −300 Xu" (Hà bought the projector, with the amount).
2. Item > 500 Xu: button "Mở bình chọn" (Open a vote) → dialog (reason, 72-hour deadline (proposed)). Hà's own ballot counts as yes.
3. Members get a notification; vote card in the fund panel: "Đồng ý" / "Không đồng ý" (Agree / Disagree), counts "5 đồng ý · 1 không đồng ý" (yes · no) with a hint such as "Sẽ qua khi hết hạn" (Passes at the deadline).
4. More than half of the members agree, or at the deadline more agree than disagree with at least 3 yes → the server buys it, puts the item into storage waiting to be placed; toast for the whole xóm "Xóm đã có <tên món>" (The xóm now has <item name>).
5. Deadline passed with fewer than 3 yes, or no votes not fewer than yes: "Bình chọn không đủ phiếu" (The vote did not get enough votes); the fund is not debited.

### L7 · Focus session and shared rhythm · F-FOC-01, F-FOC-02, F-FOC-03

1. In the quiet corner, room chip: "Nhịp 50/10" (Rhythm 50/10) + "Nhập nhịp" (Join rhythm).
2. Press "Nhập nhịp" (Join rhythm) → a focus session starts following the running cycle; the dock chip becomes a countdown clock; the character has a headphones icon; status `focusing`.
3. No shared rhythm: "Bắt đầu tập trung" (Start focusing) → choose Tự do (Free) / 25/5 / 50/10; anyone in the room can start a shared rhythm with "Bật nhịp chung cho phòng" (Start a shared rhythm for the room).
4. Break time: the chip turns green "Nghỉ 10 phút" (Break, with its length).
5. Around 60 minutes: "Vẫn đang tập trung chứ?" (Still focusing?) → "Có" (Yes) (Enter). No answer for 10 minutes: the session ends at the last answer.
6. Stop: small summary "1 giờ 15 phút · +15 Xu · một cây mới trong vườn" (Session length · Xu earned · a new tree in the garden).

## 4. Responsive and mobile web

| Size | Outside a xóm | Inside a xóm |
|---|---|---|
| ≥ 1280 | Three columns (feed) | Full HUD as in S10 |
| 1024–1279 | Two columns | Right panel 320; video strip at most 4 tiles |
| 768–1023 (tablet) | One column + drawer | Panels become a sheet covering the right side; minimap hidden by default |
| < 768 (phone) | One column, bottom bar (Bảng tin · Khám phá · Thông báo · Tôi (Feed · Explore · Notifications · Me)) | **Reduced version** (proposed): map, tap to walk, shrunken xóm card, dock with 5 buttons (mic, camera, chat, people, more), at most 2 video tiles; chat and panels are bottom sheets. Not available: item editing, map editor, screen share, background blur; whiteboard and notes are view only |

Check: no horizontal scroll at 390 px and 1280 px; touch targets ≥ 44 px on touch.

## 5. Glossary proposals

UI words that need to be in `00-glossary.md` and are not there yet (this agent does not edit the glossary):

| Proposed UI | Suggested code | Notes |
|---|---|---|
| cửa hàng (shop) | `Shop` | Where items are bought; used in `_decisions.md` |
| sổ quỹ (fund ledger) | `FundLedger` (a view of `LedgerEntry` by space) | `_decisions.md` uses "Sổ quỹ" |
| thanh điều khiển (control bar) | `Dock` | The bar of media + tool buttons at the bottom of the HUD |
| bản đồ nhỏ (minimap) | `Minimap` | |
| xem toàn cảnh (overview) | `ZoomLevel: far` | Button and zoom level; `12-world.md` uses `far` |
| chế độ chỉnh đồ vật (item edit mode) | `EditMode` | Different from the map editor (P1) |
| biên bản (minutes) | (a note attached to a `Meetup`) | used in `_decisions.md` |
| tủ đồ / đồ của tôi (wardrobe / my items) | `UserItem` | The glossary has "đồ của tôi"; the brief uses "tủ đồ nhân vật" (character wardrobe). Proposal: keep "Diện mạo" (Look) for the screen, "Bộ sưu tập" (Collection) for the tab, do not add "tủ đồ" to avoid confusion with **tủ tài liệu** (document cabinet) |
| đi tới (go to) | `goTo` (auto-walk command) | Button on events, people list |
| ngoại tuyến (offline) | | The no-network state in the whiteboard |
| lật hình mình (mirror my view) | `mirrorSelf` | In `_decisions.md` (device settings) |

## 6. Notes for other agents

- **World (`12-world.md`)**: the padlock colour on the map should use the token `lock` (terracotta `#B04520` / dark `#EE9F80`) instead of red `#e5484d`, because red is already reserved for busy, errors, REC. "In a meeting / scheduled" uses `accent` (`#3D53D3`).
- **Protocol**: the request-to-enter card needs the expiry time from the server so everyone counts from the same 60-second mark.

## NPC interactions (#459)

In “Người”, select the pin by An, Mực or Mây to walk towards the NPC. Press E nearby to open a private thread. Esc closes it. “Chơi bóng bàn” works without AI. An offers editable confirmations for calendar changes. Mực shows source links. Mây offers Radio confirmations and a quiz with selectable answers and running score. Reopening restores today's messages, while the latest completed match score and cumulative wins and losses survive the day boundary.

## 7. Change history

- 21/12/2026 — Split NPC roles, tools and private interaction state (#485).
- 15/12/2026 — Added NPC interactions (#459).

| Date | Version | Change |
|---|---|---|
| 17/10/2026 | 0.1 | First version: 20 screens, in-xóm HUD, 7 main flows, 3 settings tiers, room names changed only by owner/admins |
| 07/12/2026 | 0.2 | S9: removed "Vào mà không bật camera" and the "Lần sau vào thẳng" option (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.3 | S10 People panel: row actions are icon buttons with a tooltip (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.4 | S10 video strip: your own tile has the same size as the others (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.5 | S2, S7, S8, S20: shorter notices (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.6 | Common frame: theme switch in the top bar (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.7 | S10: the lobby chip reads "Sảnh" only (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.8 | S10: the room chip drops the mode and people count (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 0.9 | S18: names on the map at mid zoom are Hiển thị / Không hiện, no friends level (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | 1.0 | S18: reduced motion is a three-choice control Bật / Tắt / Hệ thống (approved by the project owner, see `_decisions.md`) |
| 08/12/2026 | 1.1 | S11: the whiteboard uses the Excalidraw UI instead of tldraw (approved by the project owner, see `_decisions.md`) |
| 09/12/2026 | 1.2 | S6: a non-member of an `open` xóm gets a "Tham gia" button next to "Vào xem"; an `approval` xóm shows "Cần được duyệt" (approved by the project owner, see `_decisions.md`) |
| 12/12/2026 | 1.3 | S5: "Nhắn tin" uses the most recent shared space and is disabled when none is shared (coordinator decision, see `_decisions.md`) |
| 12/12/2026 | 1.4 | S10: clarified that retry reconnects the active media room |
| 13/12/2026 | 1.5 | S9: the document shelf panel is removed; the cabinet capacity is a bar and the cabinet also opens with E; L5 uploads to the cabinet (decided by the project owner, see `_decisions.md`) |
| 13/12/2026 | 1.6 | S10: the dock has "Ping bản đồ" (#401, project owner approved, see `_decisions.md`) |
| 14/12/2026 | 1.7 | Radio panel and role-aware seek (F-GAM-10, owner approved, see `_decisions.md`) |
| 14/12/2026 | 1.8 | S14: the Tổng quan and Xóm tabs are merged into one "Xóm" tab (project owner decided, see `_decisions.md`) |
| 14/12/2026 | 1.9 | Direct Radio track selection (F-GAM-10, project owner, see `_decisions.md`) |
| 14/12/2026 | 2.0 | L6: 72-hour vote deadline (was 48, matching `02-domain.md` §3.9), the proposer counts as yes, the new passing rule and vote card counts (project owner decided, see `_decisions.md`) |
| 14/12/2026 | 2.1 | Calendar month view and direct conversation navigation (owner decision, see `_decisions.md`) |
| 15/12/2026 | 2.2 | Shop playback of AAC and MP3 discs (F-ECO-10). |
| 14/12/2026 | 2.3 | S19: tabs Diện mạo, Bộ sưu tập, Cửa hàng, balance, buy action replacing "Lưu diện mạo" while a style is not owned, and confirmation for F-ECO-07 (approved by the project owner, see `_decisions.md`) |
| 15/12/2026 | 2.4 | Add and remove owned discs in Radio. |
| 15/12/2026 | 2.5 | L6: the purchase vote no longer uses the recorder (600 Xu) as its example, since the recorder of `team_office` is now built in and not for sale (project owner decided on #340, see `_decisions.md`) |
| 15/12/2026 | 2.6 | S18 F-ACC-08: the xóm card menu no longer has "Cài đặt trong xóm này"; the settings stay in `/settings` tab "Xóm". L7: shorter rhythm chip text, and the end summary has duration and Xu only until trees exist (project owner decided, see `_decisions.md`) |
| 18/12/2026 | 2.7 | S17 defines the Mentions filter as approved on 12/12/2026 (see `_decisions.md`). |
| 21/12/2026 | 2.8 | F-FOC-02 check-in: the answer button reads "Có" instead of "Vẫn đang" (project owner decided, see `_decisions.md`). |
| 23/12/2026 | 2.9 | S11 page picker: click the row to use a page here (no pin button); "Đang bận" replaces the other board's name (project owner decided, see `_decisions.md`) |
| 27/12/2026 | 3.0 | S19: two tabs, "Đã sở hữu" and "Cửa hàng"; the shop keeps bought styles, marked "Đã mua"; the in-space shop shows no balance and keeps the preview in place (project owner decided, see `_decisions.md`) |
| 27/12/2026 | 3.1 | S18 removes automatic microphone behavior at shared rhythm breaks from focus settings (project owner decision, see `_decisions.md`) |
| 27/12/2026 | 3.2 | S6 and S14: asking to join an `approval` xóm, the "Yêu cầu tham gia" tab and the join policy setting, from the design approved in #124 (F-ADM-03, see `_decisions.md`) |
| 27/12/2026 | 3.3 | Shop: the fund-bought tab reads "Đồ vật" (project owner decided, see `_decisions.md`) |
| 27/12/2026 | 3.4 | Edit items: the bar reads "Đã sử dụng n/m" and storage opens as the "Kho đồ" side panel (project owner decided, see `_decisions.md`) |
| 27/12/2026 | 3.3 | S5 and S18 show and edit the F-SOC-01 profile fields, XP bar and streak; S18 shows the next handle change date (project owner decided, see `_decisions.md`) |
| 27/12/2026 | 3.5 | S5: the profile has no "Nhắn tin" button and no shared-xóm hint; "Bạn bè" opens the friends list (project owner decided, see `_decisions.md`) |
| 27/12/2026 | 3.5 | S11: one note per note board, route state `?note=:id` and the formatting bar (F-COL-02, see `_decisions.md`) |
| 27/12/2026 | 3.6 | S7: show only the team office and club house in the picker (project owner decided, see `_decisions.md`). |
| 27/12/2026 | 3.5 | S10 People panel: `Tắt mic` appears only when the viewer may mute the person (F-MED-12, project owner decision, see `_decisions.md`) |
