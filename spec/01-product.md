# 01 · Product

> Names follow `00-glossary.md`. Domain rules and contracts are specified in the linked domain, API, data, and realtime documents.

## 1. Product

Xóm is a browser-based 2D space for a group to work, meet, collaborate, and spend time together. The running app provides a `team_office` space with walking avatars, proximity and room calls, chat, a shared Excalidraw board, a document cabinet, calendar events, focus sessions, and a shared economy. The feature catalogue below separates working user flows from features that remain planned.

## 2. Feature catalogue

Feature codes are stable identifiers and are not reused. `Built` means the current app has the user flow and supporting server behavior. `Planned` means the full feature is not available yet, even when some contracts or lower-level code exist.

Priority describes product importance: P0 is core, P1 is next, and P2 is later. It does not describe implementation status.

| Group | Code | Related specs |
|---|---|---|
| Social | `SOC` | 05, 11 |
| World | `WLD` | 04, 12, 13 |
| Media | `MED` | 03, 04 |
| Collaboration | `COL` | 03 |
| Chat | `CHT` | 04, 02 §4.10 |
| Documents | `FIL` | 02 §4.9, 05 |
| Calendar | `CAL` | 02 §4.4 |
| Focus | `FOC` | 02 §4.1–4.2 |
| Economy | `ECO` | 02 §3 |
| Gamification | `GAM` | 02 §3–4 |
| Space management | `ADM` | 02 §2 |
| Notifications | `NTF` | 05 |
| Account and settings | `ACC` | 02 §5–6 |

### 2.1 Social (SOC)

| Code | Status | Priority | Feature (from the user's side) | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-SOC-01 | Built | P0 | Profile: profile photo, display name, `@handle`, bio, affiliation, skills, level, and streak | `handle` is unique and matches `[a-z0-9_]{3,30}`. A user can change it once every 30 days. The profile shows affiliation, skills, level, XP progress, and the current streak summary. | F-ACC-01 |
| F-SOC-02 | Built | P0 | Follow people, view mutual follows as friends, and see which xóm friends are in | Online friends update within 5 seconds after entering a xóm. The list respects each user’s presence visibility setting. | F-SOC-01 |
| F-SOC-03 | Built | P0 | Text and photo posts, reactions, and comments | Posts support up to 4 photos. Xóm posts are visible to members. Posts and images follow the access rules in `02-domain.md` §5.1. | F-SOC-01 |
| F-SOC-04 | Built | P0 | Feed of xóm posts and posts by people you follow | Newest first, 20 posts per page with a cursor; readers only see posts allowed by their audience. Reactions and comments update in the feed. | F-SOC-03 |
| F-SOC-05 | Planned | P1 | Summary (`Recap`) after a gathering, an event or a focus session ≥ 60 minutes: duration, who took part, whiteboard picture, note link; the user edits it before posting; the post says "cùng với" (together with) the people who were present and appears on their profiles | The draft is generated ≤ 30 s after the gathering/event ends; never posted automatically; only people who were present see the draft; at most one recap post per session (whoever posts first, the others see that post) | F-GAM-02, F-CAL-01 |
| F-SOC-06 | Planned | P2 | A nice share card (PNG image) for recap/streak/Wrapped to post to the feed or outside networks | A 1200×630 image generated ≤ 3 s; does not reveal other people's names if they turned off "show in recaps" (F-ACC-06) | F-SOC-05 |
| F-SOC-07 | Planned | P2 | Search for people and public xóm | Results ≤ 300 ms p95; `private`/`unlisted` xóm never appear | F-SOC-01 |
| F-SOC-08 | Planned | P2 | Explore public xóm by activity, featured status, and stars | The current page lists public xóm. Activity filters, featured placement, and star-based discovery are not available yet. | F-GAM-01, F-GAM-07 |
| F-SOC-09 | Planned | P2 | Friend suggestions (friends of friends, same xóm) | ≤ 10 suggestions, never suggests blocked people | F-SOC-02 |
| F-SOC-10 | Planned | P1 | Block and report users, posts, comments | A blocked person cannot DM, cannot see posts, cannot follow; reports go to the queue of the Owner/Admin (inside a xóm) or of the system | F-ADM-05 |
| F-SOC-11 | Planned | P1 | A "Đang có người" (People are here) card on the feed, **for xóm members only**: which room has a gathering (≥ 3 people) or an ongoing event, avatars of the people there, a **Vào** (Enter) button | Appears ≤ 30 s after the gathering/event starts, disappears when it ends; people outside the xóm never see it; respects "Riêng tư hiển thị" (Visibility privacy) | F-SOC-04, F-WLD-15 |

### 2.2 2D world (WLD)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-WLD-01 | Built | P0 | The `team_office` map in 3/4 view; camera follows the avatar | The available map loads in the browser; the world view draws the map and avatars | 12-world |
| F-WLD-02 | Built | P0 | Movement with WASD/arrows or by clicking/tapping a destination; collision with walls and items | The server rejects steps faster than the maximum speed and pulls back; `avatar:move` ≤ 20 times/s; pathfinding on destination click ≤ 100 ms | F-WLD-01 |
| F-WLD-03 | Built | P0 | Position sync for many people, smooth thanks to prediction and interpolation | p95 < 150 ms on school wifi/4G; losing 1–2 packets causes no stutter; after a network drop reconnects by itself ≤ 10 s and reloads everyone's positions | 04-realtime |
| F-WLD-04 | Built | P0 | Name and status on the avatar (online, away, busy, focusing) | A status change shows to others ≤ 1 s; `away` after 10 minutes without activity | F-ACC-05 |
| F-WLD-05 | Built | P0 | Zones with clear boundaries and template-defined talk or quiet behavior | Entering a zone updates its occupants, chat, and media context. The map defines zone behavior. Private-zone access is not available. | F-MED-02 |
| F-WLD-06 | Built | P0 | **Naming rooms**: each xóm gives each zone its own name (default from the template) | Only Owner/Admin can change; name 1–40 characters, unique within the xóm; the new name shows to everyone ≤ 2 s. The name does **not** change with events | F-ADM-02 |
| F-WLD-07 | Built | P0 | Temporary lock for an open zone | People outside a locked zone must be accepted or have an event pass, including Owner/Admin. People inside can move within it; the lock opens after the zone empties. Private zones are not available. | F-WLD-05 |
| F-WLD-08 | Built | P0 | **Ask to enter**: a person outside a locked room presses "Xin vào" (Ask to enter), a person inside accepts/declines | Everyone in the zone receives the request ≤ 1 s; nobody answers within 60 s → it expires; once accepted there are 60 s to step in; invitees of an ongoing event may walk straight in; Owner/Admin follow the same ask-to-enter flow as everyone else | F-WLD-07 |
| F-WLD-09 | Built | P0 | Interact with the built-in whiteboards, note board, cabinet, calendar, and recorder | An interaction hint appears next to an interactable item; opening a panel keeps the call visible. | F-COL-01 |
| F-WLD-10 | Built | P0 | Two camera zoom stops with the map centered on the avatar | The camera steps between the two available zoom stops. Media and zone membership continue to follow avatar position. | F-WLD-03 |
| F-WLD-11 | Planned | P0 | Areas open gradually: an area not yet open is covered by a "công trường" (construction site) + a progress bar, a wall blocks the door | Even a modified client cannot walk into a locked area (the world blocks it); area opens → everyone sees fireworks together ≤ 2 s | F-GAM-03 |
| F-WLD-12 | Built | P1 | Six emotes above the avatar’s head: 👋 ❤️ 😂 👍 👎 🎉 | An emote is shown for 3 seconds; a user can send at most one per second. | — |
| F-WLD-13 | Planned | P1 | Stage: a zone in `stage` mode, only people on the stage speak, the whole zone listens | Audience at most 50 (xóm level 4: 100); the moderator invites/removes a speaker ≤ 1 s; the audience raises hands | F-MED-02 |
| F-WLD-14 | Planned | P1 | Map editor: drag and drop items, place/rename zones, zone access permission | Only Owner/Admin; after saving everyone sees it ≤ 2 s; items cannot be placed overlapping walls/other items | F-ECO-04 |
| F-WLD-15 | Built | P1 | Go to: click a person's name or the event's "Đi tới" (Go to) button → the avatar walks there by itself | Finds a path to the nearest free tile; stops when the user presses a movement key | F-WLD-02 |
| F-WLD-16 | Planned | P2 | Follow another person; call everyone to your spot | The person called receives an invitation, and on accepting walks there by itself | F-WLD-15 |
| F-WLD-17 | Built | P0 | Layered characters (body, outfit, hair), chosen on first entry | The character creator shows a preview in 4 directions; an appearance change shows to others ≤ 2 s | 13-avatar |
| F-WLD-18 | Built | P0 | Unstuck: ask the server to move an avatar that cannot get out to a lobby spawn | `avatar:unstuck` sends intent only; at most once per 10 s per user; the server chooses a free spawn position in an unlocked area and outside every zone, on a different tile when multiple spawn positions exist. Pending movement is cleared and the new position is sent in the normal position update. Leaving a zone uses the normal zone-exit path. | F-WLD-02, 05, 07, 11 |

### 2.3 Media (MED)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-MED-01 | Built | P0 | Proximity: audio/video connect automatically when standing close, outside every zone | On at < 3 tiles, off at > 3.6 tiles; video appears ≤ 1 s (at most 3 s); volume drops with distance, at lowest 15% before cutting off; receives at most 12 video streams, nearest first; receives no stream outside the radius (checked with LiveKit statistics) | F-WLD-03 |
| F-MED-02 | Built | P0 | Zone calls: everyone in a zone hears/sees each other through the media room `zone-{zoneId}` | The token is issued only after a permission check, expires after 10 minutes; on leaving the zone it is revoked ≤ 2 s | F-WLD-05 |
| F-MED-03 | Built | P0 | Device check before entering: choose camera and microphone, preview, and see who is in the xóm | Camera and microphone controls work in prejoin; M toggles the microphone and C toggles the camera after entry. | F-ACC-09 |
| F-MED-04 | Built | P0 | Camera background blur and background image, processed on the user’s machine | No camera frames are sent to the server. The effects use the media track processor and can be turned on or off in device settings. | F-MED-03 |
| F-MED-05 | Built | P1 | Screen sharing in a zone; "Văn bản" (Text) mode (1080p15, `detail`) or "Video" | People in the zone see it ≤ 2 s; 12 pt text is readable in "Văn bản" (Text) mode | F-MED-02 |
| F-MED-06 | Built | P0 | Quality settings: send "Tự động/Tiết kiệm/Chuẩn/Cao" (Auto/Saver/Standard/High); receive "Tự động/Tiết kiệm/Chỉ âm thanh" (Auto/Saver/Audio only) | "Chỉ âm thanh" (Audio only) receives no video packets; stored in device settings | F-ACC-09 |
| F-MED-07 | Planned | P1 | Projector: a screen share appears as a picture on the zone wall, still visible while walking around | Needs a `projector` item; the picture updates at ≥ 10 FPS | F-ECO-04 |
| F-MED-08 | Planned | P1 | Focus measurement by camera (opt-in), only stores a number of seconds | Off by default; only stores `focus_seconds`, no images; does not affect Xu | F-FOC-01 |
| F-MED-09 | Planned | P1 | AR face filters (glasses, hats) | ≥ 24 FPS on a mid-range laptop, turns itself off if lower | F-MED-04 |
| F-MED-10 | Planned | P2 | The character blinks and moves its lips following the real face when the cam is off | Runs on the machine, sends no frames | F-MED-08 |
| F-MED-11 | Built | P2 | Recorder for meetings and workshops; recordings stay available for 30 days | A recording starts after consent is requested; a refusal moves that person out of the zone and no answer within 60 seconds counts as consent. Only real people count. Members can watch or download the speaker-view recording in the app. A recording stops after 2 hours; there is no hourly fee. The built-in meeting B recorder is free; a purchased recorder costs 750 Xu, can only be placed in meeting rooms, and is limited to one per room. | F-ECO-04 |
| F-MED-12 | Planned | P0 | Muting other people (Owner/Admin, event host) | The muted person sees a notice; can unmute themselves | F-ADM-05 |

### 2.4 Collaboration (COL)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-COL-01 | Built | P0 | Whiteboard (Excalidraw) attached to a `whiteboard` item, cursors with name and colour | 10 people drawing at once, strokes appear on other machines ≤ 300 ms; drawing still works without network, and merges by itself without losing strokes when the network returns; reopening the next day it is unchanged | F-WLD-09 |
| F-COL-02 | Planned | P0 | Rich text notes (Tiptap) attached to a `note_board` | Autosave (debounce 2 s, at most 10 s); edit offline then sync | F-WLD-09 |
| F-COL-03 | Planned | P1 | Minutes: an ongoing event opens a note by itself as the minutes, attached to the event | The note is created ≤ 5 s after the event starts (if the event host turned it on) | F-CAL-01 |
| F-COL-04 | Planned | P1 | History: who entered a zone when, for how long; a whiteboard picture when a gathering ends | Included in the recap; only members can view | F-GAM-02 |
| F-COL-05 | Planned | P2 | Version history of whiteboard/note, restoring an old version | Keeps the 30 latest versions | F-COL-01 |
| F-COL-06 | Planned | P2 | Whiteboard timelapse (the cheap alternative to the recorder) | Built from the Yjs history, no video recording | F-COL-05 |
| F-COL-07 | Built | P1 | Whiteboard pages per xóm: save, rename, delete, duplicate pages; show any page on any whiteboard of the xóm | A page drawn in meeting room B opens in meeting room A; a page open on one whiteboard cannot be taken to another; at most 30 pages | F-COL-01 |

### 2.5 Chat (CHT)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-CHT-01 | Built | P0 | Xóm channel: all members online | Messages reach everyone ≤ 500 ms p95; scroll back through history 50 messages/page | F-WLD-03 |
| F-CHT-02 | Built | P0 | Room channel for people standing in the zone, according to server position | The client does not send `zoneId`; entering a zone loads its recent messages. People outside the xóm cannot read the channel. | F-WLD-05 |
| F-CHT-03 | Built | P0 | Direct messages between two people, independent of position | Messaging works when the other person is in another xóm and follows the recipient’s “who can DM me” setting. User blocking is planned in F-SOC-10. | F-ACC-06 |
| F-CHT-04 | Built | P0 | Xóm and room message bubbles above the avatar’s head | Bubbles show for 4 seconds at both camera presets and follow the account display setting. | F-ACC-04 |
| F-CHT-05 | Built | P1 | Pick or paste checked images in Xóm, Room and DM chat, with an optional caption | Xóm images use the cabinet folder "Từ chat" (From chat). Room and DM images use private R2, one message and its send-time audience. Recheck message access before issuing a five-minute URL. Follow 06 §8 retention; private previews do not count as file opens. | F-CHT-02, F-CHT-03, F-FIL-01 |
| F-CHT-06 | Planned | P1 | Edit/delete your own messages; Owner/Admin delete other people's messages | Editing within 15 minutes; a deleted message shows "Tin đã bị xoá" (Message deleted) | F-ADM-05 |

### 2.6 Documents (FIL)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-FIL-01 | Built | P0 | The xóm's document cabinet (in the lobby from the start): folders, upload, download, search by name | Every member can view and upload; 25 MB/file, 1 GB/xóm (level 3+: 3 GB); only PDF, images, docx/pptx/xlsx, txt/md, zip, checking both extension and magic bytes; the cabinet cannot be deleted/sold | F-WLD-09 |
| F-FIL-04 | Built | P0 | Deletion: the uploader deletes their file, Owner/Admin delete any file; soft delete for 30 days | A deleted file disappears from the list at once; can be restored within 30 days (Owner/Admin) | F-FIL-01 |
| F-FIL-05 | Planned | P1 | Reporting files; Owner/Admin hide immediately | 3 reports from 3 different people hide it automatically pending review | F-ADM-05 |
| F-FIL-07 | Planned | P2 | Virus scan after upload (port `FileScanner`) | The upload flow does not change; an infected file hides itself | F-FIL-01 |

### 2.7 Calendar (CAL)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-CAL-01 | Built | P1 | A calendar board in the lobby from the start; creating events: name, time, kind (meeting/work/fun/other), hosting zone, description | Duration 5 minutes – 12 hours; appears on every member's calendar ≤ 2 s | F-WLD-09 |
| F-CAL-02 | Built | P1 | Repeating events: daily, weekly by weekday, or monthly | An occurrence can be edited or cancelled by itself; a series edit or cancellation affects future occurrences. At most 52 occurrences. | F-CAL-01 |
| F-CAL-03 | Built | P1 | Answering "Tham gia / Có thể / Không" (Attending / Maybe / No); comments under the event | Answer counts update ≤ 2 s | F-CAL-01 |
| F-CAL-04 | Built | P1 | Reminder 10 minutes ahead with a “Đi tới” (Go to) button | Reminders go to people who answered Attending or Maybe and invitees who have not answered, accurate to ±30 seconds. The button calls F-WLD-15. | F-NTF-01 |
| F-CAL-05 | Built | P1 | Zone reservation and private events | Two events cannot hold the same zone at overlapping times. Invitees can enter a zone held by a private event. | F-WLD-05 |
| F-CAL-06 | Built | P1 | Real attendance (from `zone_visits`) and punctuality | Attended: in the zone ≥ min(10 minutes, 50% of the duration); on time: entered within [−10, +5] minutes around the start time | F-GAM-02 |
| F-CAL-07 | Built | P2 | A personal `.ics` link for each user (one way) | Readable by Google/Apple Calendar; the link can be changed (revoking the old one) | F-CAL-01 |
| F-CAL-08 | Planned | P2 | When an event starts, a shared rhythm turns on by itself in the zone (event host's option) | The rhythm starts on time ±5 s | F-FOC-03 |

### 2.8 Focus (FOC)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-FOC-01 | Built | P0 | Focus sessions of free length: press "Bắt đầu tập trung" (Start focusing), the avatar shows an icon, press stop when done | The clock is kept by the server; no keyboard/mouse measuring, no requirement for the tab to be visible; one session per user at a time | F-WLD-04 |
| F-FOC-02 | Built | P0 | The check-in question "Vẫn đang tập trung chứ?" (Still focusing?) every 60 minutes | Answered with one key or from a push notification; no answer for 10 minutes → the session ends at the last confirmation, the part before it is still kept | F-FOC-01 |
| F-FOC-03 | Built | P1 | Shared room rhythm (25/5, 50/10): anyone in the zone can turn it on, a newcomer sees "Nhịp 50/10" and chooses to join | All clients differ by ≤ 1 s; joining midway enters the running cycle | F-FOC-01 |
| F-FOC-04 | Built | P1 | Personal rhythm (free, 25/5, 50/10) | Break time earns no Xu | F-FOC-01 |
| F-FOC-05 | Built | P2 | My focus time board (by day/week, compared only with yourself) | There is no system-wide leaderboard | F-FOC-01 |

### 2.9 Economy (ECO)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-ECO-01 | Built | P0 | Xu and XP wallets; every change is an append-only ledger entry | Balances can be rebuilt from `ledger_entries`; each `idempotencyKey` is written only once | |
| F-ECO-02 | Built | P0 | Automatic Xu rewards per the table in `02-domain.md §3`, "+5 Xu" effect | Rewards are computed by the worker from `BusEvent`; the client receives `wallet:changed` ≤ 5 s after the source event; daily caps and diminishing returns exactly as the functions in `packages/core/src/rules/economy.ts` | F-ECO-01 |
| F-ECO-03 | Built | P0 | Xóm fund: 20% of every reward goes into the fund automatically; members contribute more personal Xu | Minimum contribution 1 Xu; personal Xu cannot be transferred to others | F-ECO-01 |
| F-ECO-04 | Built | P0 | The xóm shop: Owner/Admin buy eligible items from the fund and place them on the map | The shop sells only the current catalog; a purchase charges once and creates the item in the same transaction. Room-limited items must be placed in an eligible room. | F-ECO-03 |
| F-ECO-05 | Built | P0 | Member vote for an item purchase over 500 Xu | A vote lasts 72 hours. It can pass early with more than half of eligible members voting yes; at the deadline it passes with more yes than no and at least 3 yes votes, or fewer in a space with fewer than 4 eligible members. An item is bought after the vote passes. | F-ECO-04 |
| F-ECO-06 | Built | P0 | Fund ledger public to members | Every credit/debit of the fund shows who, why, when; guests cannot view | F-ECO-03 |
| F-ECO-07 | Built | P1 | Wearable styles bought with personal Xu | The shop has `Đã sở hữu` and `Cửa hàng` tabs. Owned styles stay listed in the shop with an `Đã mua` label. The in-space shop has no balance display; the preview remains fixed while the list scrolls. A purchased style remains owned permanently. | F-WLD-17 |
| F-ECO-08 | Planned | P1 | Thanks: give 3 Xu to someone who helped you (with a file if any) | Only when the two were in the same zone within the last 5 minutes; receives 10, gives 5 times/day, each pair 2 times/day | F-ECO-02 |
| F-ECO-09 | Built | P1 | Store eligible bought items and place them again later; no reselling | Bought items and the built-in recorder can be moved; the recorder cannot be stored. The radio, cabinet, calendar, whiteboards, and note board cannot be moved or stored. Stored items occupy no placement slot. | F-ECO-04 |
| F-ECO-10 | Planned | P2 | Premium radio discs: Owner/Admin buy a curated disc for the xóm radio with the fund | Disc endpoints and playback code exist, but no discs are for sale until their music rights are confirmed. | F-ECO-04, F-GAM-10 |

### 2.10 Gamification (GAM)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-GAM-01 | Built | P0 | Xóm level 1–4 by total Xu ever contributed (spending the fund does not lower the level), each level opens item slots and privileges | Thresholds 0 / 1,500 / 5,000 / 12,000; level up → the whole xóm is notified ≤ 5 s | F-ECO-03 |
| F-GAM-02 | Built | P0 | Gathering: ≥ 3 members in the same zone for ≥ 30 minutes (doing anything) → +15 Xu each | The worker detects it from `zone_visits` exactly as `detectGatherings`; at most 3 times/day/person | F-WLD-05 |
| F-GAM-03 | Planned | P0 | Construction project: open an area with Xu + a mix of contributions (focus hours, shared notes, gatherings ≥ 4 people) | The progress bar updates ≤ 5 s; all goals met → the area opens, fireworks | F-WLD-11, F-ECO-05 |
| F-GAM-04 | Planned | P1 | Streak (solo) + 1 day-off ticket/week: a day with ≥ 25 minutes of focus or 1 gathering | +5 → +20 Xu by length; missing 1 day uses a ticket automatically | F-FOC-01 |
| F-GAM-06 | Planned | P1 | Garden: each focus session ≥ 25 minutes plants one tree in the xóm garden | A tree withers only when you stop early yourself or miss a check-in; leaving the tab does not wither it; a withered tree is "watered back" by the next session ≥ 25 minutes | F-FOC-01 |
| F-GAM-07 | Planned | P2 | Xóm stars 1–5 from utility + scenery | Formula `spaceStars`; 5 stars enter "Xóm đẹp tuần này" (Beautiful xóm this week) | F-ECO-04 |
| F-GAM-08 | Planned | P1 | Weekly quests (user, xóm): for example "cả xóm 20 giờ tập trung" (the whole xóm focuses for that many hours), "3 sự kiện có ≥ 5 người" (events with enough people) | 50–300 Xu; progress shows ≤ 5 s | F-ECO-02 |
| F-GAM-10 | Built | P1 | Lofi radio (built into the coffee corner, not sold): synchronised background music, same volume for everyone in the coffee zone | All clients differ by ≤ 1 s; can be turned off in device settings (volume) | F-ECO-04 |
| F-GAM-11 | Planned | P2 | Mascot (cat, 400 Xu): happy when the xóm is busy, sleeps when it is empty | Mood follows the number of people online; never "dies" | F-ECO-04 |
| F-GAM-12 | Planned | P2 | Guestbook: guests visiting a public xóm leave a note | The xóm owner is notified; Owner/Admin can delete; 1 note per guest per day | F-SOC-08 |
| F-GAM-13 | Planned | P2 | End-of-term Xóm Wrapped: total hours, the friends you spent the most time with, the first item the group bought | Share card F-SOC-06 | F-SOC-06 |

### 2.11 Xóm management (ADM)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-ADM-01 | Built | P0 | Create a xóm from the available `team_office` template; choose public, unlisted, or private visibility | A new xóm has a lobby, document cabinet, calendar board, whiteboards, the meeting B note board, and the built-in meeting B recorder. | 12-world |
| F-ADM-02 | Built | P0 | Space roles: owner, admin, member, and guest | Role assignment and permission checks follow the matrix in `02-domain.md` §2. Every zone is open to every member; private-zone access is planned separately. | — |
| F-ADM-03 | Built | P0 | Invitations and join policy, including requests for approval | Invites support expiry, use limits, revocation, and roles. Public and unlisted xóm can use open or approval entry; Owners/Admins can approve or reject requests. | F-ADM-02 |
| F-ADM-04 | Planned | P1 | Private-zone access settings | Only Owner/Admin can set which members may enter a private zone. All current zones are open to every member. | F-ADM-02 |
| F-ADM-05 | Planned | P1 | Moderation: removal, bans, message deletion, file hiding, and reports | Member removal is available. Bans, report queues, message moderation, and file reporting are not available as a complete flow. | F-ADM-02 |
| F-ADM-06 | Planned | P2 | Xóm statistics: number of people online by hour, total focus hours, number of gatherings, Xu in/out of the fund | Only Owner/Admin; data lags ≤ 1 hour | — |
| F-ADM-07 | Planned | P2 | Change the xóm template while keeping bought items in storage | Only the Owner can change the template; items that do not fit the new template go to storage. | F-ECO-09 |
| F-ADM-08 | Planned | P1 | Transferring xóm ownership, deleting the xóm | Only Owner; deleting a xóm requires retyping its name | — |

### 2.12 Notifications (NTF)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-NTF-01 | Built | P1 | Realtime in-app notifications: follow, comment, invite, event about to start, request to enter, xóm level up, vote | Appear ≤ 2 s; mark as read; page `/notifications` | F-ACC-07 |
| F-NTF-02 | Built | P1 | Push notifications (Web Push): event reminder, check-in, DM, request to enter | Only when the user allows it; answer a check-in right from the notification | F-NTF-01 |
| F-NTF-03 | Planned | P2 | Digest email (tomorrow's events, the xóm's week) | Can be turned off per kind; has an unsubscribe link | F-NTF-01 |

### 2.13 Account and settings (ACC)

| Code | Status | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|---|
| F-ACC-01 | Built | P0 | Sign up/sign in with Google or email (magic link); Turnstile on sign-up | Access token 15 minutes, refresh token in an httpOnly cookie; on first entry create the character and a short profile | — |
| F-ACC-02 | Planned | P0 | Temporary guest account for a public xóm | A guest account has no wallet and earns no Xu; it expires 24 hours after creation. | F-ACC-01 |
| F-ACC-03 | Built | P0 | **Account settings** (`UserSettings`, server): theme, language, time zone | Change on machine A, machine B sees it ≤ 5 s (or on next load); only the parts changed from the default are stored | F-ACC-01 |
| F-ACC-04 | Built | P1 | Display settings: chat bubbles, names at mid zoom, and reduced motion | Display settings apply to the map and account interface. | F-ACC-03 |
| F-ACC-05 | Built | P0 | Status: online/away/busy set by yourself; "busy" turns off push notifications except event reminders | `away` automatically after 10 minutes, does not affect rewards | F-WLD-04 |
| F-ACC-06 | Planned | P1 | Privacy: who can DM you, who sees you online or where you are, showing “focusing”, and appearing in recaps | Current DM, presence, and focus privacy controls are enforced by the server. The recap visibility control is unavailable until recaps are built. | F-ACC-03 |
| F-ACC-07 | Built | P1 | Notification preferences by kind and channel (in app, push, email) | The account settings matrix stores a preference for each notification kind and channel. | F-NTF-01 |
| F-ACC-08 | Built | P1 | Settings within a xóm: mute its notifications or chat notifications, and pin the xóm | Settings are stored per membership; pin at most 5 xóm. | F-ACC-07 |
| F-ACC-09 | Built | P0 | **Device settings** (`DeviceSettings`, browser only): camera, mic, speaker, mirroring, background blur, quality, volume, zoom, panel layout | Not sent to the server; another browser starts from the defaults | F-MED-03 |
| F-ACC-10 | Built | P1 | Focus: default rhythm and answering check-ins through push notifications | Per account | F-FOC-03 |
| F-ACC-11 | Planned | P0 | Delete an account and all its data, or download the user’s data | Deletion waits 14 days and signing in again cancels it; then data is hard-deleted. Data export and deletion endpoints are not available yet. | — |

## 3. Non-functional requirements

| Group | Requirement |
|---|---|
| Performance | 60 FPS with 50 avatars; space load < 5 s; position p95 < 150 ms; world tick 15 Hz; at most 12 received video streams; REST p95 < 300 ms (feed < 500 ms); chat message p95 < 500 ms |
| Scale | 50 people per space and 200 concurrent users in the system; phase 2 above 150–200 people per space follows `03-architecture.md` §9 |
| Security | EdDSA JWT access token for 15 minutes and an httpOnly refresh cookie; zod checks on every payload; the server enforces movement speed; LiveKit tokens last 10 minutes; rate limits by IP and user; files served from `files.xom.app`; Turnstile on sign-up |
| Privacy | Camera effects run on the user's machine; the recorder requests consent, moves a person who refuses outside the zone, and treats no answer within 60 seconds as consent; focus measurement is opt-in and stores only seconds; private xóm do not appear in search; no keyboard or mouse activity measurement; account deletion is planned |
| Stability | Uptime target ≥ 99%; daily Postgres backups with 7 copies kept; reconnect after network loss ≤ 10 s; worker restarts do not lose rewards (consumer group and idempotency) |
| Browsers | Latest Chrome, Edge, Firefox, and Safari on desktop; WebGL required. Phones support feed, chat, calendar, and voice; the full map is not required |
| Accessibility | Keyboard control for the map; labelled buttons; WCAG AA contrast; respect `prefers-reduced-motion` and the account setting; status information does not rely on colour alone |
| Language | Vietnamese UI with full diacritics; the app has an i18n frame for English |
| Observability | JSON logs with shared fields (`service`, `traceId`, `userId`); Sentry; an economy dashboard for Xu in and out per day |

## 4. Out of scope

- Native apps, 3D/VR, and writing a custom SFU.
- Real-money payments, buying Xu with money, and transferring Xu between people.
- A system-wide personal leaderboard or ranking by focus hours.
- Measuring keyboard or mouse activity or requiring the tab to stay visible to grant rewards.
- Two-way sync with Google or Apple Calendar; calendar integration is one-way `.ics`.
