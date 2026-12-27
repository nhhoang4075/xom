# 01 · Product

> Names follow `00-glossary.md`. Detailed rules (permissions, Xu, state machines): `02-domain.md`. Numbers marked "(proposed)" are defaults, to be rebalanced after the beta.
> Sources: PRD v1.0 (`docs/_source/prd-v1.html`), PRD v2 (`docs/index.html`), `spec/_decisions.md`. In case of conflict, `_decisions.md` and this spec are right.

## 1. Vision

Xóm is a 2D virtual space in the browser where a group (class, club, team, group of friends) **lives its shared life**: focused work, meetings, projects, fun, events. Each group has its own xóm: you walk around as a character, come close and you talk, step into a room and the whole room hears each other; whiteboards, notes, documents and the calendar sit right on the map. Real time spent together turns into Xu; the whole group pools Xu to buy items, open new areas and upgrade the xóm. The biggest reward belongs to the whole group, not to any one person.

## 2. Sample users

| Person | Context | Needs | Success is when |
|---|---|---|---|
| **An**, year 3 student | A group of 4–6 friends who sit doing homework and chatting every evening | Get in fast, see friends online, a whiteboard, sit and focus together | A whole 2-hour session without switching apps; comes back every evening for the pair streak, the garden, the group's construction projects |
| **Vy**, club president | A workshop for 30–40 people every month, split into discussion groups then brought back together | A stage, a small room for each group, an event calendar, reminders to members | Splitting into groups without creating more calls; ≥ 5 people arrive on time |
| **Thầy Hùng** (teacher Hùng), lecturer | Online office hours for students | A private room with access permission, locking the room during a private conversation, screen sharing | Students drop by with questions without an appointment; the next one waits with "Xin vào" (Ask to enter) instead of barging in |
| **Team Minh**, 6 people on a project | A student startup/capstone team working remotely | A room for the daily stand-up, a quiet working corner, a shared document cabinet, recurring meetings | The 15-minute meeting starts on time; project documents sit in one cabinet; everyone sees who is focusing |

## 3. Goals and metrics

| Group | Metric | Target | Source |
|---|---|---|---|
| Fast entry | From clicking an invite link to standing in the room (has an account) | < 30 seconds | PRD v1 |
| | Loading a space (map + connection) | < 5 seconds | PRD v1 |
| Realtime | Position latency between two people, p95 | < 150 ms | PRD v1 |
| | From coming close to seeing video | < 3 seconds (aim 1 second) | PRD v1 |
| | Calls that connect successfully (including school wifi) | ≥ 95% | PRD v1 |
| Scale | People/space · concurrent in the whole system | 50 · 200 | PRD v1 |
| | FPS with 50 avatars, mid-range laptop | 60 | PRD v1 |
| Retention | Beta users who come back in week 2 | ≥ 40% | PRD v2 |
| | Gatherings per week during the beta | ≥ 20 | PRD v1 (changed "group study session" → gathering) |
| | Active spaces that buy ≥ 1 item in the first week | ≥ 60% | PRD v2 |
| | Active spaces that open ≥ 1 area before the beta ends | ≥ 1 area | PRD v2 |
| | Active users with a streak ≥ 7 days | ≥ 25% (proposed) | |
| | Events with ≥ 5 people attending per week | ≥ 10 (proposed) | |
| Economy quality | Xu from activity flagged as suspected cheating | < 5% | PRD v2 |
| | Users who hit the daily Xu cap | < 10% (proposed) | |
| Satisfaction | SUS score after the beta | ≥ 70 | PRD v1 |
| | Real beta users (class, club, team) | ≥ 100 | PRD v1 |

## 4. Feature catalogue

Code convention: `F-<GROUP>-<number>`, **stable forever** (a removed feature is marked "Dropped", the code is not reused). Issues, PRs and E2E tests carry this code.
P0: required for the thesis defence/beta version. P1: should have, done once the P0 of that area is stable. P2: if there is time left.
The actual order of work follows **the first version (v1)** in §4.15: only 27 of the 51 P0 belong to v1, the other 24 P0 are done in later versions. The priority column of each feature does not change.
The "Old code" column points to PRD v1 (A1…E5).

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

### 4.1 Social (SOC)

| Code | Priority | Feature (from the user's side) | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-SOC-01 | P0 | Profile: profile photo, display name, `@handle`, bio, school/workplace, skills, level, streak | `/u/:handle` loads < 1 s p95; `handle` unique, lowercase `[a-z0-9_]{3,30}` (matches `06-data.md`); handle can be changed at most 1 time/30 days (proposed) | F-ACC-01 | A2 |
| F-SOC-02 | P0 | Follow people; friends list (mutual follows); see which xóm friends are in. Following a xóm when not a member: later (§8) | Online friends show "Đang ở <xóm>" (Now in <xóm>) ≤ 5 s after they enter; people who turned on status hiding (F-ACC-06) are not shown | F-SOC-01 | A3 |
| F-SOC-03 | P0 | Text + photo posts (at most 4 photos), reactions, comments. Audience per `02-domain.md` §5.1; in v1 posts inside a xóm are always visible to members only, there is no audience selector yet | After posting, readers of the post who have the feed open see "Có bài mới" (New posts) ≤ 3 s; photos ≤ 10 MB, compressed automatically | F-SOC-01 | A4 |
| F-SOC-04 | P0 | Feed: posts of the xóm you are a member of and of the people you follow (only posts you can read) | Newest first, no ranking, 20 posts/page, cursor; p95 < 500 ms with 10,000 posts; the "Có bài mới" (New posts) bar needs no reload; reactions are grouped ("An, Bình và 3 người khác"); at the end of the new posts there is a line "Bạn đã xem hết bài mới" (You have seen all new posts) | F-SOC-03 | A5 |
| F-SOC-05 | P1 | Summary (`Recap`) after a gathering, an event or a focus session ≥ 60 minutes: duration, who took part, whiteboard picture, note link; the user edits it before posting; the post says "cùng với" (together with) the people who were present and appears on their profiles | The draft is generated ≤ 30 s after the gathering/event ends; never posted automatically; only people who were present see the draft; at most one recap post per session (whoever posts first, the others see that post) | F-GAM-02, F-CAL-01 | D4 |
| F-SOC-06 | P2 | A nice share card (PNG image) for recap/streak/Wrapped to post to the feed or outside networks | A 1200×630 image generated ≤ 3 s; does not reveal other people's names if they turned off "show in recaps" (F-ACC-06) | F-SOC-05 | |
| F-SOC-07 | P2 | Search for people and public xóm | Results ≤ 300 ms p95; `private`/`unlisted` xóm never appear | F-SOC-01 | A7 |
| F-SOC-08 | P2 | Explore: public xóm that are busy, "Xóm nổi bật" (Featured xóm) (level 4), "Xóm đẹp tuần này" (Beautiful xóm this week) (5 stars) | List updates ≤ 1 minute; only `visibility = public` | F-GAM-01, F-GAM-07 | |
| F-SOC-09 | P2 | Friend suggestions (friends of friends, same xóm) | ≤ 10 suggestions, never suggests blocked people | F-SOC-02 | A8 |
| F-SOC-10 | P1 | Block and report users, posts, comments | A blocked person cannot DM, cannot see posts, cannot follow; reports go to the queue of the Owner/Admin (inside a xóm) or of the system | F-ADM-05 | E3 |
| F-SOC-11 | P1 | A "Đang có người" (People are here) card on the feed, **for xóm members only**: which room has a gathering (≥ 3 people) or an ongoing event, avatars of the people there, a **Vào** (Enter) button | Appears ≤ 30 s after the gathering/event starts, disappears when it ends; people outside the xóm never see it; respects "Riêng tư hiển thị" (Visibility privacy) | F-SOC-04, F-WLD-15 | |

### 4.2 2D world (WLD)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-WLD-01 | P0 | Tiled map seen in 3/4 view, camera follows the character | The sample map loads < 5 s on 4G; 60 FPS with 50 avatars on a mid-range laptop | 12-world | B1 |
| F-WLD-02 | P0 | Movement with WASD/arrows or by clicking/tapping a destination; collision with walls and items | The server rejects steps faster than the maximum speed and pulls back; `avatar:move` ≤ 20 times/s; pathfinding on destination click ≤ 100 ms | F-WLD-01 | B2 |
| F-WLD-03 | P0 | Position sync for many people, smooth thanks to prediction and interpolation | p95 < 150 ms on school wifi/4G; losing 1–2 packets causes no stutter; after a network drop reconnects by itself ≤ 10 s and reloads everyone's positions | 04-realtime | B3 |
| F-WLD-04 | P0 | Name and status on the avatar (online, away, busy, focusing) | A status change shows to others ≤ 1 s; `away` after 10 minutes without activity | F-ACC-05 | B4 |
| F-WLD-05 | P0 | Zone (room): clear boundaries, talk / quiet / stage modes; public / private zones by `zone_access` | Entering a zone: you hear/see everyone in the zone ≤ 2 s, outsiders cannot hear; people without permission are stopped at the boundary with the reason; a quiet zone turns mic/cam off by itself, and restores them on leaving | F-MED-02 | B5 |
| F-WLD-06 | P0 | **Naming rooms**: each xóm gives each zone its own name (default from the template) | Only Owner/Admin can change; name 1–40 characters, unique within the xóm; the new name shows to everyone ≤ 2 s. The name does **not** change with events | F-ADM-02 | |
| F-WLD-07 | P0 | **Room lock**: people in an open zone press lock when meeting | A padlock appears on the map at every zoom level ≤ 1 s; people without an accepted request or event pass, including Owner/Admin, are stopped at the boundary; people inside can move within the zone but must unlock before leaving; the lock opens by itself ≤ 2 s after the last person leaves the zone; a private zone has no lock button | F-WLD-05 | |
| F-WLD-08 | P0 | **Ask to enter**: a person outside a locked room presses "Xin vào" (Ask to enter), a person inside accepts/declines | Everyone in the zone receives the request ≤ 1 s; nobody answers within 60 s → it expires; once accepted there are 60 s to step in; invitees of an ongoing event may walk straight in; Owner/Admin follow the same ask-to-enter flow as everyone else | F-WLD-07 | |
| F-WLD-09 | P0 | Interactive items: stand next to one, press E to open (whiteboard, note, cabinet, calendar…) | The hint "Nhấn E" (Press E) appears within ≤ 1 tile; the overlay opens ≤ 500 ms, video keeps running in a corner | F-COL-01 | B6 |
| F-WLD-10 | P0 | Overview: 3 zoom levels near/mid/overview; in overview you see who is where, zones in a meeting "🎥 4", padlocks, event signs | Every avatar of the space is received at every zoom level; zoom changes at 60 FPS; audio always follows the avatar position, not the camera | F-WLD-03 | (revises QĐ-4) |
| F-WLD-11 | P0 | Areas open gradually: an area not yet open is covered by a "công trường" (construction site) + a progress bar, a wall blocks the door | Even a modified client cannot walk into a locked area (the world blocks it); area opens → everyone sees fireworks together ≤ 2 s | F-GAM-03 | |
| F-WLD-12 | P1 | Emotes above the avatar's head: 👋 ❤️ 😂 👍 👎 🎉 | Shown for 3 s; at most 1 emote/s per person; xóm level 2 opens the xóm's own emote set | | B8 |
| F-WLD-13 | P1 | Stage: a zone in `stage` mode, only people on the stage speak, the whole zone listens | Audience at most 50 (xóm level 4: 100); the moderator invites/removes a speaker ≤ 1 s; the audience raises hands | F-MED-02 | B7 |
| F-WLD-14 | P1 | Map editor: drag and drop items, place/rename zones, zone access permission | Only Owner/Admin; after saving everyone sees it ≤ 2 s; items cannot be placed overlapping walls/other items | F-ECO-04 | B9 |
| F-WLD-15 | P1 | Go to: click a person's name or the event's "Đi tới" (Go to) button → the avatar walks there by itself | Finds a path to the nearest free tile; stops when the user presses a movement key | F-WLD-02 | B10 |
| F-WLD-16 | P2 | Follow another person; call everyone to your spot | The person called receives an invitation, and on accepting walks there by itself | F-WLD-15 | B10 |
| F-WLD-17 | P0 | Layered characters (body, outfit, hair), chosen on first entry | The character creator shows a preview in 4 directions; an appearance change shows to others ≤ 2 s | 13-avatar | A2 |
| F-WLD-18 | P0 | Unstuck: ask the server to move an avatar that cannot get out to a lobby spawn | `avatar:unstuck` sends intent only; at most once per 10 s per user; the server chooses a free spawn position in an unlocked area and outside every zone, on a different tile when multiple spawn positions exist. Pending movement is cleared and the new position is sent in the normal position update. Leaving a zone uses the normal zone-exit path. | F-WLD-02, 05, 07, 11 | |

### 4.3 Media (MED)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-MED-01 | P0 | Proximity: audio/video connect automatically when standing close, outside every zone | On at < 3 tiles, off at > 3.6 tiles; video appears ≤ 1 s (at most 3 s); volume drops with distance, at lowest 15% before cutting off; receives at most 12 video streams, nearest first; receives no stream outside the radius (checked with LiveKit statistics) | F-WLD-03 | C1 |
| F-MED-02 | P0 | Zone calls: everyone in a zone hears/sees each other through the media room `zone-{zoneId}` | The token is issued only after a permission check, expires after 10 minutes; on leaving the zone it is revoked ≤ 2 s | F-WLD-05 | C2 |
| F-MED-03 | P0 | Device check (prejoin): choose camera, mic, speaker, test sound, see who is in the xóm | Devices are remembered next time (device settings); goes straight in if "không hỏi lại" (do not ask again) was chosen; toggle mic, cam with keys M, C | F-ACC-09 | C3 |
| F-MED-04 | P0 | Background blur, background image replacement, running on the user's machine | No frames sent to the server; if FPS < 24 it turns itself off and says so | F-MED-03 | C4 |
| F-MED-05 | P1 | Screen sharing in a zone; "Văn bản" (Text) mode (1080p15, `detail`) or "Video" | People in the zone see it ≤ 2 s; 12 pt text is readable in "Văn bản" (Text) mode | F-MED-02 | C5 |
| F-MED-06 | P0 | Quality settings: send "Tự động/Tiết kiệm/Chuẩn/Cao" (Auto/Saver/Standard/High); receive "Tự động/Tiết kiệm/Chỉ âm thanh" (Auto/Saver/Audio only) | "Chỉ âm thanh" (Audio only) receives no video packets; stored in device settings | F-ACC-09 | |
| F-MED-07 | P1 | Projector: a screen share appears as a picture on the zone wall, still visible while walking around | Needs a `projector` item; the picture updates at ≥ 10 FPS | F-ECO-04 | |
| F-MED-08 | P1 | Focus measurement by camera (opt-in), only stores a number of seconds | Off by default; only stores `focus_seconds`, no images; does not affect Xu | F-FOC-01 | C6 |
| F-MED-09 | P1 | AR face filters (glasses, hats) | ≥ 24 FPS on a mid-range laptop, turns itself off if lower | F-MED-04 | C7 |
| F-MED-10 | P2 | The character blinks and moves its lips following the real face when the cam is off | Runs on the machine, sends no frames | F-MED-08 | C8 |
| F-MED-11 | P2 | Recorder: records a meeting/workshop, kept 30 days | Records when someone in the zone asks; anyone who refuses is moved out of the zone and no answer within 60 seconds counts as consent; only real people count; a REC light above everyone's head; the video is a speaker view of the cameras, microphones and screen shares; members watch it in the app or download it; charges the fund 50 Xu/hour; stops by itself when the fund runs out | F-ECO-04 | (new, PRD v1 excluded it) |
| F-MED-12 | P0 | Muting other people (Owner/Admin, event host) | The muted person sees a notice; can unmute themselves | F-ADM-05 | E3 |

### 4.4 Collaboration (COL)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-COL-01 | P0 | Whiteboard (Excalidraw) attached to a `whiteboard` item, cursors with name and colour | 10 people drawing at once, strokes appear on other machines ≤ 300 ms; drawing still works without network, and merges by itself without losing strokes when the network returns; reopening the next day it is unchanged | F-WLD-09 | D2 |
| F-COL-02 | P0 | Rich text notes (Tiptap) attached to a `note_board` | Autosave (debounce 2 s, at most 10 s); edit offline then sync | F-WLD-09 | D3 |
| F-COL-03 | P1 | Minutes: an ongoing event opens a note by itself as the minutes, attached to the event | The note is created ≤ 5 s after the event starts (if the event host turned it on) | F-CAL-01 | |
| F-COL-04 | P1 | History: who entered a zone when, for how long; a whiteboard picture when a gathering ends | Included in the recap; only members can view | F-GAM-02 | D4 |
| F-COL-05 | P2 | Version history of whiteboard/note, restoring an old version | Keeps the 30 latest versions (proposed) | F-COL-01 | D6 |
| F-COL-06 | P2 | Whiteboard timelapse (the cheap alternative to the recorder) | Built from the Yjs history, no video recording | F-COL-05 | |
| F-COL-07 | P1 | Whiteboard pages per xóm: save, rename, delete, duplicate pages; show any page on any whiteboard of the xóm | A page drawn in meeting room B opens in meeting room A; a page open on one whiteboard cannot be taken to another; at most 30 pages (proposed) | F-COL-01 | |

### 4.5 Chat (CHT)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-CHT-01 | P0 | Xóm channel: all members online | Messages reach everyone ≤ 500 ms p95; scroll back through history 50 messages/page | F-WLD-03 | D1 |
| F-CHT-02 | P0 | Room (zone) channel: people standing in the zone according to the server position | The client does not send `zoneId`; on entering a zone you see the 50 latest messages from the last 24 hours; private zone: people without permission cannot read the history | F-WLD-05 | D1 |
| F-CHT-03 | P0 | Direct messages (DM) between two people, independent of position | Messaging works when the other person is in another xóm; respects the "who can DM me" setting and blocks | F-ACC-06 | D1 |
| F-CHT-04 | P0 | Xóm/room message bubbles above the avatar's head | Shown for 4 s; hidden at the overview level; can be turned off in account settings | F-ACC-04 | |
| F-CHT-05 | P1 | Pick or paste checked images in Xóm, Room and DM chat, with an optional caption | Xóm images use the cabinet folder "Từ chat" (From chat). Room and DM images use private R2, one message and its send-time audience. Recheck message access before issuing a five-minute URL. Follow 06 §8 retention; private previews do not count as file opens. | F-CHT-02, F-CHT-03, F-FIL-01 | |
| F-CHT-06 | P1 | Edit/delete your own messages; Owner/Admin delete other people's messages | Editing within 15 minutes; a deleted message shows "Tin đã bị xoá" (Message deleted) | F-ADM-05 | |
| — | — | Dropped: "people nearby" chat | | | D1 (part) |

### 4.6 Documents (FIL)

| Code | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|
| F-FIL-01 | P0 | The xóm's document cabinet (in the lobby from the start): folders, upload, download, search by name | Every member can view and upload; 25 MB/file, 1 GB/xóm (level 3+: 3 GB); only PDF, images, docx/pptx/xlsx, txt/md, zip, checking both extension and magic bytes; the cabinet cannot be deleted/sold | F-WLD-09 |
| F-FIL-02 | — | **Dropped** (13/12/2026): room document shelf. Every file is in the document cabinet (F-FIL-01) | — | — |
| F-FIL-03 | — | **Dropped** (13/12/2026): shelf upgrades, pins on the wall, projecting a PDF from the shelf | — | — |
| F-FIL-04 | P0 | Deletion: the uploader deletes their file, Owner/Admin delete any file; soft delete for 30 days | A deleted file disappears from the list at once; can be restored within 30 days (Owner/Admin) | F-FIL-01 |
| F-FIL-05 | P1 | Reporting files; Owner/Admin hide immediately | 3 reports from 3 different people hide it automatically pending review (proposed) | F-ADM-05 |
| F-FIL-06 | — | **Dropped** (13/12/2026): shelf sprite with 4 states | — | — |
| F-FIL-07 | P2 | Virus scan after upload (port `FileScanner`) | The upload flow does not change; an infected file hides itself | F-FIL-01 |

### 4.7 Calendar (CAL)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-CAL-01 | P1 | A calendar board in the lobby from the start; creating events: name, time, kind (meeting/work/fun/other), hosting zone, description | Duration 5 minutes – 12 hours; appears on every member's calendar ≤ 2 s | F-WLD-09 | E4 |
| F-CAL-02 | P1 | Repetition (RRULE): daily, weekly by weekday, monthly | Edit "only this one" or "the whole series"; at most 52 occurrences | F-CAL-01 | |
| F-CAL-03 | P1 | Answering "Tham gia / Có thể / Không" (Attending / Maybe / No); comments under the event | Answer counts update ≤ 2 s | F-CAL-01 | E4 |
| F-CAL-04 | P1 | Reminder 10 minutes ahead with a "Đi tới" (Go to) button | Sent to people who answered "Tham gia/Có thể" (Attending/Maybe) and to invitees who have not answered, accurate to ±30 s; the "Đi tới" (Go to) button calls F-WLD-15 | F-NTF-01 | E4 |
| F-CAL-05 | P1 | Zone reservation: the zone shows "Đang có lịch: …" (Booked now: …); for a private event (`invited`) only invitees may enter | Two events cannot hold the same zone at overlapping times; the event sign is visible even at the overview level | F-WLD-05 | |
| F-CAL-06 | P1 | Real attendance (from `zone_visits`) and punctuality | Attended: in the zone ≥ min(10 minutes, 50% of the duration); on time: entered within [−10, +5] minutes around the start time | F-GAM-02 | |
| F-CAL-07 | P2 | A personal `.ics` link for each user (one way) | Readable by Google/Apple Calendar; the link can be changed (revoking the old one) | F-CAL-01 | |
| F-CAL-08 | P2 | When an event starts, a shared rhythm turns on by itself in the zone (event host's option) | The rhythm starts on time ±5 s | F-FOC-03 | |

### 4.8 Focus (FOC)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-FOC-01 | P0 | Focus sessions of free length: press "Bắt đầu tập trung" (Start focusing), the avatar shows an icon, press stop when done | The clock is kept by the server; no keyboard/mouse measuring, no requirement for the tab to be visible; one session per user at a time | F-WLD-04 | (replaces D5) |
| F-FOC-02 | P0 | The check-in question "Vẫn đang tập trung chứ?" (Still focusing?) every 60 minutes | Answered with one key or from a push notification; no answer for 10 minutes → the session ends at the last confirmation, the part before it is still kept | F-FOC-01 | |
| F-FOC-03 | P1 | Shared room rhythm (25/5, 50/10): anyone in the zone can turn it on, a newcomer sees "Nhịp 50/10" and chooses to join | All clients differ by ≤ 1 s; joining midway enters the running cycle | F-FOC-01 | D5 |
| F-FOC-04 | P1 | Personal rhythm (free, 25/5, 50/10) | Break time earns no Xu | F-FOC-01 | |
| F-FOC-05 | P2 | My focus time board (by day/week, compared only with yourself) | There is no system-wide leaderboard | F-FOC-01 | |

### 4.9 Economy (ECO)

| Code | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|
| F-ECO-01 | P0 | Xu and XP wallets; every change is an append-only ledger entry | Balances can be rebuilt from `ledger_entries`; each `idempotencyKey` is written only once | |
| F-ECO-02 | P0 | Automatic Xu rewards per the table in `02-domain.md §3`, "+5 Xu" effect | Rewards are computed by the worker from `BusEvent`; the client receives `wallet:changed` ≤ 5 s after the source event; daily caps and diminishing returns exactly as the functions in `packages/core/src/rules/economy.ts` | F-ECO-01 |
| F-ECO-03 | P0 | Xóm fund: 20% of every reward goes into the fund automatically; members contribute more personal Xu | Minimum contribution 1 Xu; personal Xu cannot be transferred to others | F-ECO-01 |
| F-ECO-04 | P0 | Xóm item shop: Owner/Admin buy items ≤ 500 Xu from the fund and place them on the map | Pressing buy twice because of lag charges only once; purchase and item creation in the same transaction; everyone sees the new item ≤ 2 s | F-ECO-03 |
| F-ECO-05 | P0 | Vote for buying items > 500 Xu (and starting construction projects): a member proposes; it is bought when more than half of the members agree, or at the deadline when more members agreed than disagreed and at least 3 agreed (fewer in a very small xóm) | Deadline 72 hours; members who did not vote do not count against it; closes early once more than half agree or it can no longer pass; accounts < 3 days old cannot vote | F-ECO-04 |
| F-ECO-06 | P0 | Fund ledger public to members | Every credit/debit of the fund shows who, why, when; guests cannot view | F-ECO-03 |
| F-ECO-07 | P1 | Wearables for characters bought with personal Xu | One appearance layer; bought once, usable forever | F-WLD-17 |
| F-ECO-08 | P1 | Thanks: give 3 Xu to someone who helped you (with a file if any) | Only when the two were in the same zone within the last 5 minutes; receives 10, gives 5 times/day, each pair 2 times/day | F-ECO-02 |
| F-ECO-09 | P1 | Storing items into the xóm storage, placing them again later; no reselling | Stored items occupy no placement slot | F-ECO-04 |
| F-ECO-10 | P2 | Premium radio discs: Owner/Admin buy a curated disc for the xóm radio with the fund; members preview a short clip; the xóm owns the disc | One disc charges a xóm only once, even when buy is pressed twice because of lag; the server decides the price (1–500 Xu), membership and balance; preview ≤ 20 s; only discs with confirmed music rights go on sale | F-ECO-04, F-GAM-10 |

### 4.10 Gamification (GAM)

| Code | Priority | Feature | Acceptance criteria | Depends on |
|---|---|---|---|---|
| F-GAM-01 | P0 | Xóm level 1–4 by total Xu ever contributed (spending the fund does not lower the level), each level opens item slots and privileges | Thresholds 0 / 1,500 / 5,000 / 12,000; level up → the whole xóm is notified ≤ 5 s | F-ECO-03 |
| F-GAM-02 | P0 | Gathering: ≥ 3 members in the same zone for ≥ 30 minutes (doing anything) → +15 Xu each | The worker detects it from `zone_visits` exactly as `detectGatherings`; at most 3 times/day/person | F-WLD-05 |
| F-GAM-03 | P0 | Construction project: open an area with Xu + a mix of contributions (focus hours, shared notes, gatherings ≥ 4 people) | The progress bar updates ≤ 5 s; all goals met → the area opens, fireworks | F-WLD-11, F-ECO-05 |
| F-GAM-04 | P1 | Streak (solo) + 1 day-off ticket/week: a day with ≥ 25 minutes of focus or 1 gathering | +5 → +20 Xu by length; missing 1 day uses a ticket automatically | F-FOC-01 |
| F-GAM-05 | — | **Dropped** (23/10/2026): pair streak and pair quests. Personal quests and whole-xóm quests (F-GAM-08) replace them | — | — |
| F-GAM-06 | P1 | Garden: each focus session ≥ 25 minutes plants one tree in the xóm garden | A tree withers only when you stop early yourself or miss a check-in; leaving the tab does not wither it; a withered tree is "watered back" by the next session ≥ 25 minutes | F-FOC-01 |
| F-GAM-07 | P2 | Xóm stars 1–5 from utility + scenery | Formula `spaceStars`; 5 stars enter "Xóm đẹp tuần này" (Beautiful xóm this week) | F-ECO-04 |
| F-GAM-08 | P1 | Weekly quests (user, xóm): for example "cả xóm 20 giờ tập trung" (the whole xóm focuses for that many hours), "3 sự kiện có ≥ 5 người" (events with enough people) | 50–300 Xu; progress shows ≤ 5 s | F-ECO-02 |
| F-GAM-09 | P1 | Hall of fame board (250 Xu): who was thanked a lot, who hosted events this week | **No** ranking by focus hours | F-ECO-04 |
| F-GAM-10 | P1 | Lofi radio (built into the coffee corner, not sold): synchronised background music, same volume for everyone in the coffee zone | All clients differ by ≤ 1 s; can be turned off in device settings (volume) | F-ECO-04 |
| F-GAM-11 | P2 | Mascot (cat, 400 Xu): happy when the xóm is busy, sleeps when it is empty | Mood follows the number of people online; never "dies" | F-ECO-04 |
| F-GAM-12 | P2 | Guestbook: guests visiting a public xóm leave a note | The xóm owner is notified; Owner/Admin can delete; 1 note/guest/day (proposed) | F-SOC-08 |
| F-GAM-13 | P2 | End-of-term Xóm Wrapped: total hours, the friends you spent the most time with, the first item the group bought | Share card F-SOC-06 | F-SOC-06 |
| — | — | Dropped: exam season Boss, Train, Pixel wall, Pomodoro as the unit for computing rewards | | |

### 4.11 Xóm management (ADM)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-ADM-01 | P0 | Create a xóm from a template (office, classroom, café…); visibility public/unlisted/private | After creation you can enter ≤ 10 s; the xóm comes with a lobby, document cabinet, calendar board, whiteboard | 12-world | E1 |
| F-ADM-02 | P0 | Roles owner/admin/member/guest. Per-zone access (`zone_access`, `private` zones): postponed, not done in this phase (project owner decided 23/10/2026, see `_decisions.md`); every zone is `open` to every member | Exactly the matrix in `02-domain.md §2` (roles) | | E2 |
| F-ADM-03 | P0 | Invites: link/code, expiry, number of uses; xóm join policy `joinPolicy` (join by yourself or must be approved, 02 §2.3); with `approval`, a person asks and Owner/Admin approve or reject, 02 §2.3 | Default 7 days, 100 uses (proposed); revocation takes effect immediately | F-ADM-02 | E1 |
| F-ADM-04 | P1 | Zone settings: name (F-WLD-06); `privacy` postponed, not done in this phase (project owner decided 23/10/2026, see `_decisions.md`) | Only Owner/Admin | F-WLD-06 | |
| F-ADM-05 | P1 | Moderation: remove, ban from the xóm, mute, delete messages, hide files, view reports | Removed: leaves the xóm ≤ 2 s, can come back if an invite is still valid; banned: cannot come back | F-ADM-02 | E3 |
| F-ADM-06 | P2 | Xóm statistics: number of people online by hour, total focus hours, number of gatherings, Xu in/out of the fund | Only Owner/Admin; data lags ≤ 1 hour | | E5 |
| F-ADM-07 | P2 | Changing the xóm template (bought items are kept in storage) | Only Owner; items that cannot be placed in the new template go to storage | F-ECO-09 | |
| F-ADM-08 | P1 | Transferring xóm ownership, deleting the xóm | Only Owner; deleting a xóm requires retyping its name | | |

### 4.12 Notifications (NTF)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-NTF-01 | P1 | Realtime in-app notifications: follow, comment, invite, event about to start, request to enter, xóm level up, vote | Appear ≤ 2 s; mark as read; page `/notifications` | F-ACC-07 | A6 |
| F-NTF-02 | P1 | Push notifications (Web Push): event reminder, check-in, DM, request to enter | Only when the user allows it; answer a check-in right from the notification | F-NTF-01 | |
| F-NTF-03 | P2 | Digest email (tomorrow's events, the xóm's week) | Can be turned off per kind; has an unsubscribe link | F-NTF-01 | |

### 4.13 Account and settings (ACC)

| Code | Priority | Feature | Acceptance criteria | Depends on | Old code |
|---|---|---|---|---|---|
| F-ACC-01 | P0 | Sign up/sign in with Google or email (magic link); Turnstile on sign-up | Access token 15 minutes, refresh token in an httpOnly cookie; on first entry create the character and a short profile | | A1 |
| F-ACC-02 | P0 | Trying it out as a guest (public xóm) | Guests have no wallet and earn no Xu; kept for at most 24 hours (proposed) | F-ACC-01 | |
| F-ACC-03 | P0 | **Account settings** (`UserSettings`, server): theme, language, time zone | Change on machine A, machine B sees it ≤ 5 s (or on next load); only the parts changed from the default are stored | F-ACC-01 | |
| F-ACC-04 | P1 | Display settings: chat bubbles, names at mid zoom, reduced motion | Per account | F-ACC-03 | |
| F-ACC-05 | P0 | Status: online/away/busy set by yourself; "busy" turns off push notifications except event reminders | `away` automatically after 10 minutes, does not affect rewards | F-WLD-04 | |
| F-ACC-06 | P1 | Privacy: who can DM you, who sees you online/where you are, showing "focusing", appearing in recaps | Enforced on the server (not just hidden in the UI) | F-ACC-03 | |
| F-ACC-07 | P1 | Notifications by kind × channel (in app, push, email) | Matrix in `02-domain.md §6` | F-NTF-01 | |
| F-ACC-08 | P1 | **Settings within a xóm** (`MemberSettings`, server): mute notifications of this xóm, mute chat notifications of the xóm, pin the xóm | Per xóm; pin at most 5 xóm (proposed) | F-ACC-07 | |
| F-ACC-09 | P0 | **Device settings** (`DeviceSettings`, browser only): camera, mic, speaker, mirroring, background blur, quality, volume, zoom, panel layout | Not sent to the server; another browser starts from the defaults | F-MED-03 | |
| F-ACC-10 | P1 | Focus: default rhythm and answering check-ins through push notifications | Per account | F-FOC-03 | |
| F-ACC-11 | P0 | Deleting the account and all data; downloading my data | Waits 14 days (signing in again cancels), then hard delete; see `02-domain.md §5` | | (PRD v1 §08) |

### 4.14 Totals

| Group | P0 | P1 | P2 | Total |
|---|---|---|---|---|
| SOC | 4 | 5 | 1 | 10 |
| WLD | 12 | 4 | 1 | 17 |
| MED | 6 | 4 | 2 | 12 |
| COL | 2 | 2 | 2 | 6 |
| CHT | 4 | 2 | 0 | 6 |
| FIL | 3 | 3 | 1 | 7 |
| CAL | 0 | 6 | 2 | 8 |
| FOC | 2 | 2 | 1 | 5 |
| ECO | 6 | 3 | 0 | 9 |
| GAM | 3 | 6 | 4 | 13 |
| ADM | 3 | 3 | 2 | 8 |
| NTF | 0 | 2 | 1 | 3 |
| ACC | 6 | 5 | 0 | 11 |
| **Total** | **51** | **47** | **17** | **115** |

### 4.15 Scope of the first version (v1) and later versions

Decided by the project owner on 24/10/2026 (see `_decisions.md`): build the core loop to see the shape of the product early; the in-depth features of each area go to later versions. The §4 rule stays: "minimal" means fewer features, not behaviour different from the spec; every feature that entered v1 is done completely according to its acceptance criteria.

**Core loop of v1**: enter a xóm, walk around and see each other, talk (chat, hear each other when close), do things together (whiteboard, documents, focus). No Xu, fund, shop or xóm level in the v1 table below; the economy is scheduled right after it, in the three phases listed under the table.

| Area | In v1 (27 P0) | P0 left for later versions (24) |
|---|---|---|
| ACC | 01, 03, 05, 09 | 02 trying as a guest, 11 deleting the account (done before opening to the public) |
| SOC | 01 | 02, 03, 04 (follow, posts, feed) |
| ADM | 01, 02, 03 | — |
| WLD | 01, 02, 03, 04, 05, 09, 17 | 06 naming rooms, 07 room lock, 08 ask to enter, 10 three zoom levels, 11 gradually opening areas |
| MED | 01, 02, 03 | 04 background blur, 06 quality, 12 muting other people |
| COL | 01 whiteboard | 02 notes |
| CHT | 01, 02, 03, 04 | — |
| FIL | 01 document cabinet, 04 deletion | — |
| FOC | 01, 02 | — |
| ECO | — | 01–04, 06 and 07 (wallet, rewards, fund, shop, fund ledger, wearables) scheduled in phases A–D below; 05 voting later |
| GAM | — | 01 xóm level and 02 gatherings scheduled in phases A–B below; 03 construction projects later |

- **No economy in the v1 table**: focus sessions (F-FOC-01) still run but no Xu is computed until phase A starts; acceptance criteria that mention Xu, the fund or rewards apply from the phase that builds them.
- **Economy phases** (scheduled by the project owner on 10/12/2026, see `_decisions.md`; each phase is one or more PRs per feature code):

| Phase | Content | Features |
|---|---|---|
| A: earning | worker consumers with the daily cap (Redis `cap:*`), rewards from gatherings and whiteboard contributions, `wallet:changed`, the wallet endpoints; the focus reward joins when F-FOC-01 emits `focus.ended` | F-ECO-01, F-ECO-02 (partly), F-GAM-02 |
| B: fund | the fund, contribution and fund ledger endpoints, xóm level from total contributions | F-ECO-03, F-ECO-06, F-GAM-01 |
| C: shop | the purchase endpoint: the Owner/Admin buys an item up to 500 Xu from the fund and places it, `item.purchased` | F-ECO-04 |
| D: wearables | prices of wearable styles, buying a style with personal Xu, listing my items (project owner decided 13/12/2026, see `_decisions.md`) | F-ECO-07 |

  **Logic only**: the phases cover the worker, services, REST endpoints and realtime messages; the web screens of the economy (wallet chip and page, fund panel, shop) are not part of them and are built later by the project owner.

  Later: F-ECO-05 voting and so the purchase of items above 500 Xu, F-GAM-03, F-ECO-08–09, and other unscheduled P1/P2 of ECO and GAM.
- **All P1 and P2 belong to later versions by default**, except explicitly scheduled features and the parts already finished, which stay in the code.
- Parts already built that belong to later versions (wallet and ledger, follows and feed, pure-rule items in `packages/core`, moderation…) **stay as they are**, not yet wired into the v1 UI.

## 5. Non-functional requirements

| Group | Requirement |
|---|---|
| Performance | 60 FPS with 50 avatars; space load < 5 s; position p95 < 150 ms; tick 15 Hz; video ≤ 12 received streams; REST p95 < 300 ms (feed < 500 ms); chat message p95 < 500 ms |
| Scale | 50 people/space, 200 concurrent (measured with k6 with 200 bots); phase 2 (> 150–200 people/space) per `03-architecture.md §9` |
| Security | EdDSA JWT 15 minutes, refresh cookie httpOnly; zod checks every payload; the server blocks moving above the speed limit; LiveKit token per room, 10 minutes; rate limits by IP and user; files served from `files.xom.app`; Turnstile on sign-up |
| Privacy | Video processing on the machine; no recording except the recorder when everyone agrees; focus measurement is opt-in, only stores a number of seconds; private xóm do not appear in search; no keyboard/mouse measuring; the account can be deleted |
| Stability | Uptime ≥ 99% during the beta; daily Postgres backups, 7 copies kept; after a network drop reconnects by itself ≤ 10 s; rewards are not lost when the worker restarts (consumer group + idempotency) |
| Browsers | Latest Chrome, Edge, Firefox, Safari on desktop; WebGL required. Phones: feed, chat, calendar, voice (the full map is not required) |
| Accessibility | The map can be controlled entirely with the keyboard; every button has a label; WCAG AA contrast; respects `prefers-reduced-motion` and the "reduced motion" setting; status information does not rely on colour alone |
| Language | UI in Vietnamese with diacritics; an i18n frame ready for English (P2) |
| Observability | JSON logs with shared fields (`service`, `traceId`, `userId`); Sentry; an economy dashboard (Xu in/out per day) |

## 6. Out of scope

- Native apps, 3D/VR, writing our own SFU.
- Real money payments, buying Xu with money, transferring Xu between people.
- A system-wide personal leaderboard; ranking by focus hours.
- Measuring keyboard/mouse activity or requiring the tab to be visible in order to grant rewards.
- Two-way sync with Google/Apple Calendar (only one-way `.ics`).
- Dropped: exam season Boss, Train, Pixel wall, people-nearby chat, Pomodoro as the computing unit, body animations for sitting and waving (the avatar only idles and walks; emotes stay icons above the head).

## 7. Roadmap (14 weeks, 7 sprints)

> The table below is the original roadmap. From 24/10/2026 the order of work follows §4.15: finish v1 first; the ECO and GAM features scheduled in §4.15 (phases A–C) come right after the v1 core loop; the remaining in-depth parts of S2–S5 are done in later versions, not yet scheduled.

| Sprint | Weeks | Goal | Features |
|---|---|---|---|
| S0 · Foundations | 1–2 | Bun monorepo, Railway + Cloudflare + LiveKit Cloud, first contract, first Tiled map in Phaser 4, trying Excalidraw + Yjs | (infrastructure), F-WLD-01 (prototype) |
| S1 · Walking around | 3–4 | Sign-in, profile, creating a xóm, walking together | F-ACC-01, F-ACC-03, F-ACC-09, F-SOC-01, F-ADM-01, F-WLD-01, 02, 03, 04, 17, F-MED-03 |
| S2 · Meeting each other | 5–6 | Proximity, zones, room lock, chat; k6 for the world | F-MED-01, 02, 04, 06, 12, F-WLD-05, 06, 07, 08, 10, F-CHT-01, 02, 03, 04, F-ADM-02, 03 → **M1 (internal alpha)** |
| S3 · Doing things together + core economy | 7–8 | Whiteboard, notes, document cabinet, focus sessions, wallet/ledger, rewards, shop | F-COL-01, 02, F-WLD-09, F-FIL-01, 04, F-FOC-01, 02, F-ECO-01–06, F-GAM-02 |
| S4 · Building together + social | 9–10 | Xóm levels, areas, construction projects, feed | F-GAM-01, 03, F-WLD-11, F-SOC-02, 03, 04, F-ACC-02, 05, F-ACC-11 → **M2 (beta)**: all P0 done |
| S5 · Beta, balancing | 11–12 | Calendar, shared rhythm, streak, garden, functional items, notifications; measure real Xu, tune prices | F-CAL-01–06, F-FOC-03, 04, F-GAM-04, 06, 08, 09, 10, F-MED-05, 07, F-NTF-01, 02, F-SOC-05, 10, 11, F-ADM-04, 05, 08, F-CHT-05, 06, F-FIL-05, F-ACC-04, 06, 07, 08, 10, F-ECO-07, 08, 09, F-WLD-12, 13, 14, 15, F-COL-03, 04 |
| S6 · Finishing | 13–14 | Remaining P1, P2 if there is time, load test with 200 people, demo | P2: F-SOC-06, 07, F-GAM-07, 11, 12, 13, F-MED-08–11, F-CAL-07, 08, F-COL-05, 06, F-ADM-06, 07, F-SOC-08, 09, F-WLD-16, F-FOC-05, F-NTF-03, F-FIL-07 → **M3** |

Short of time: cut P2 first, then the P1 of S5 in reverse table order; keep all P0.

## 8. Later: extending the social network to people outside the xóm

**Agreed order (18/10/2026):** first finish the whole experience of members **inside** one xóm (the world, meeting each other, doing things together, building together, the in-xóm feed, recaps, F-SOC-11). Everything that takes the xóm out to outsiders is done after M2, when there are real xóm in regular use. Always follow the principle in `02-domain.md` §5.1: nothing is exposed outside by itself.

| Item | Already has a code | Notes |
|---|---|---|
| Audience selector when posting (`public` · `followers` · `friends`) | F-SOC-03 | Schema and API already have `audience`; only the UI is missing |
| Following a xóm when not a member; the xóm's `public` posts appear in followers' feeds | F-SOC-02 | The `follows` table already has `target_kind = space` |
| Image share cards to outside networks | F-SOC-06 | |
| Search for people and public xóm | F-SOC-07 | |
| Explore public xóm; ordered by how "alive" they are (people gathering now + gatherings in 7 days, decaying over time), not by member count | F-SOC-08 | Proposed ordering |
| Follow suggestions based on time spent in the same room + mutual friends, only people of the same xóm | F-SOC-09 | Proposed computation: `docs/mang-xa-hoi.html` |
| Guestbook for guests visiting a public xóm | F-GAM-12 | |
| "Mở cửa" (Open house): the xóm owner turns it on for a time window, followers may visit with the guest role | not yet | Proposed |
| Twinned xóm: a door linking two xóm on the map, shared events | not yet | Proposed |
| "Thời gian bên nhau" (Time together): total hours two people spent in the same room, visible only to the two, shared when both agree | not yet | Proposed; needs a name in the glossary |
| Thanks with a sentence, shown on the profile | not yet | Proposed |

## Change history

| Version | Date | Change |
|---|---|---|
| 0.1 | 17/10/2026 | First version, merging PRD v1, PRD v2 and `_decisions.md` |
| 0.2 | 18/10/2026 | Priority to the in-xóm experience: the feed includes the xóm you are a member of, F-SOC-11 "Đang có người" (People are here) (members only), recaps say "cùng với" (together with); F-SOC-06/07/08 moved down to P2; added §8 "Later: extending to outsiders" |
| 0.3 | 20/10/2026 | F-SOC-01: `handle` 3–30 characters, matching `06-data.md` (approved by the project owner, see `_decisions.md`) |
| 0.4 | 24/10/2026 | Added §4.15 scope of the first version (v1): 27 of the 51 P0; the economy (ECO, GAM) and the in-depth parts left for later versions (approved by the project owner, see `_decisions.md`) |
| 0.5 | 02/12/2026 | F-WLD-17: characters composed of three layers `body`, `outfit`, `hair` instead of eight layers (approved by the project owner, see `_decisions.md`) |
| 0.6 | 03/12/2026 | F-WLD-08: once accepted there are 60 s to step in (was 2 minutes, matching `04-realtime.md` §8); F-MED-03: keys M, C (was M, V, matching `10-ui.md` §7.1). Decided by the project owner, see `_decisions.md` |
| 0.7 | 03/12/2026 | Sprint S5 no longer lists F-GAM-05, dropped on 23/10/2026 |
| 0.8 | 07/12/2026 | §6: sitting and waving avatar animations listed as dropped (decided by the project owner, see `_decisions.md`) |
| 0.9 | 07/12/2026 | Security and F-MED-02: the LiveKit token lives 10 minutes (decided by the project owner, see `_decisions.md`) |
| 0.10 | 07/12/2026 | F-ADM-04: the zone mode is no longer a setting (decided by the project owner, see `_decisions.md`) |
| 0.11 | 08/12/2026 | F-COL-01 and S0: the whiteboard is drawn with Excalidraw instead of tldraw (decided by the project owner, see `_decisions.md`) |
| 0.12 | 10/12/2026 | §4.15: the economy (F-ECO-01–04, 06, F-GAM-01, 02) is scheduled in phases A–C after the v1 core loop; voting and construction projects stay later (decided by the project owner, see `_decisions.md`) |
| 0.13 | 12/12/2026 | F-WLD-18: server-selected unstuck action to a free lobby spawn (requested by the project owner, see `_decisions.md`) |
| 0.14 | 13/12/2026 | F-FIL-02, 03, 06 dropped: no room document shelf, every file is in the document cabinet (decided by the project owner, see `_decisions.md`) |
| 0.15 | 13/12/2026 | F-WLD-12 adopts the approved emote order and both thumb gestures (#373). |
| 0.16 | 14/12/2026 | F-ECO-05: a vote also passes at the deadline with more yes than no and at least 3 yes (decided by the project owner, see `_decisions.md`) |
| 0.17 | 14/12/2026 | §4.15: F-ECO-07 (buying wearables with personal Xu) scheduled as phase D after phase C (decided by the project owner on 13/12/2026, see `_decisions.md`) |
| 0.18 | 15/12/2026 | F-FOC-03: the room chip reads "Nhịp 50/10 · còn 23 phút" (project owner decided, see `_decisions.md`) |
| 0.19 | 21/12/2026 | F-MED-11: one person can record for the zone, anyone who refuses leaves the zone, no answer counts as consent, only real people count, the video is a speaker view and members watch it in the app (project owner decided on #482, see `_decisions.md`) |
| 0.20 | 27/12/2026 | F-FOC-03 and F-ACC-10 no longer include automatic microphone behavior at shared rhythm breaks (project owner decision, see `_decisions.md`) |
| 0.21 | 27/12/2026 | F-ADM-03: the join request flow is built now (project owner decided, see `_decisions.md`) |
| 0.22 | 27/12/2026 | F-GAM-10: the radio is not sold in the shop (project owner decided, see `_decisions.md`) |
| 0.23 | 27/12/2026 | F-FOC-03: the room chip reads "Nhịp 50/10" without the time left (project owner decided, see `_decisions.md`) |
