# 00 · Standard names (glossary)

> **Source of truth for naming.** All code, schemas, messages, documents and UI text use exactly the names here.
> To add or change a name: edit this file first, in the same PR as the code.
> The "Do not use" column is a ban list: a reviewer or agent who sees such a name fixes it.

## 1. Naming rules

| Place | Rule | Example |
|---|---|---|
| Code (TS, Go, Python…) | English. Types: `PascalCase`; variables, fields: `camelCase` | `SpaceItem`, `zoneId` |
| UI | Vietnamese with diacritics, following the "UI" column below | "Phòng", "Quỹ xóm" |
| Postgres tables | `snake_case`, plural; columns `snake_case` | `space_items.placed_by` |
| JSON (REST and realtime) | `camelCase`, same as TS | `{ "spaceItemId": "…" }` |
| Realtime messages | `entity:verb`. Client sends: imperative verb. Server sends: past tense or a state noun | `chat:send` → `chat:message`; `space:snapshot` |
| Internal events (EventBus) | `entity.pastTense` | `focus.ended`, `item.purchased` |
| REST paths | plural nouns, `kebab-case`, nested at most 2 levels | `/spaces/:spaceId/meetups` |
| Redis keys | `entity:{id}:thing` | `presence:{spaceId}` |
| Layers and objects in Tiled | `kebab-case`; a prefix for special layers | `area:terrace`, `zone:meeting-a` |
| Asset files | `kebab-case`, no diacritics | `hair-bob-brown.png` |
| IDs | UUIDv7 as a string; a reference field is `<entity>Id` | `meetupId` |
| Static keys (catalog, template) | `snake_case`, stable forever | `item: fame_board`, `template: team_office` |
| Time | REST: ISO 8601 UTC. Realtime: `t` = epoch ms in server time. DB: `timestamptz`. A "day" (limits, streaks): in the time zone of the user (personal rules) or of the xóm (xóm rules), see 02 §6.5 | |
| Coordinates | `x, y` = world pixels (integers). `tx, ty` = tile coordinates. 1 tile = 32px | |
| Direction | `dir: 'down' \| 'left' \| 'right' \| 'up'` | |

Bare words that are easy to misread are banned. Always be explicit:

| Bare word | Use instead |
|---|---|
| `room` | `zone` (a room on the map) or `mediaRoom` (a LiveKit room) |
| `event` | `meetup` (an event on the calendar), `message` (a realtime unit) or `busEvent` (an internal event) |
| `session` | `focusSession`. Sign-in uses `refreshToken`; a WebSocket connection uses `connection` |
| `message` (for chat) | `chatMessage` |
| `document` | `collabDoc` (Yjs) or `file` (an uploaded file) |
| `object` (for a thing on the map) | `spaceItem` |
| `player`, `character` | `avatar` |
| `avatarUrl` | `photoKey` (profile photo) |

## 2. Product and space

| Code | UI | Definition | Do not use |
|---|---|---|---|
| — | **Xóm** (capitalised) | The product name | |
| `Space` | **xóm** | A separate 2D world of one group (class, club, team, group of friends). Has a map, members, a fund, a level | world, server, workspace, room |
| `Template` | mẫu xóm | A set of pre-drawn Tiled maps used to create a space (`template: team_office`). Static, lives in the repo | map preset |
| `Map` | bản đồ | The Tiled JSON file of a template, containing layers, areas, zones, base items | level, world map |
| `MapLayer` | — | Fixed Tiled layer names: `floor`, `floor-decor`, `walls`, `wall-decor`, `decor`, `items`, `over`, `collision`, `zones`, `spawns`. `decor` is the fixed furnishing of the map, **not** a SpaceItem. Object prefixes: `zone:`, `door:`, `stage:`, `label:`. Details: `12-world.md` | |
| `minLevel` | — | Tiled property: a part of the map only appears from this xóm level | |
| `Area` | khu | A part of the map that unlocks gradually. Tiled group layer `area:<key>`; state in `space_areas`. An area not yet opened is covered by a **công trường** (construction site) picture | chunk, expansion, region |
| `Elevation` | độ cao | The height an avatar stands at on the map, an integer with 0 = ground (`12-world.md` §3.2). Not the xóm level | level, floor, layer |
| `Stairs` | cầu thang | The only way from one elevation to another; map data | ramp, ladder |
| `Zone` | **phòng** | A bounded region on the map. People standing in the same zone hear each other, share a chat. Tiled object `zone:<key>`; each space gives the zone its own `name` ("Phòng Giải tích") | room, region, "khu" (area) |
| `ZonePrivacy` | công khai / riêng tư | `open`: any member can enter. `private`: only people in `zone_access` | |
| `ZoneLock` | **khoá phòng** | A temporary state of an `open` zone that has people in it: people without an accepted request or event pass, including Owner/Admin, must ask to enter. A person inside must unlock before leaving. Owner/Admin can unlock from outside by targeting the zone with `zone:unlock`; without a target, the sender unlocks the zone they occupy. Unlocks by itself with `emptied` when the last person leaves, or with `no_unlocker` when people remain but none can unlock | lock (bare), private (that is a long-term setting) |
| `Knock` | **xin vào** | A request to enter a locked zone; someone inside the zone accepts or declines | join request, "gõ cửa" (knock on the door) (in code) |
| `ZoneMode` | trò chuyện / yên lặng / sân khấu | `talk`: the whole zone hears each other. `quiet`: chat only, no mic. `stage`: only people on the stage speak | |
| `ZoneKind` | loại phòng | What a zone is for: `meeting`, `focus`, `pantry`, `garden`, `event`. Items can be limited to some kinds (`rooms`) | |
| `Proximity` | lại gần | Outside every zone, audio and video connect automatically when two avatars are near each other | nearby chat |
| `Lobby` | sảnh | The first area of every template, where avatars appear | spawn |
| `Prejoin` | kiểm tra thiết bị | The screen for choosing camera and mic before entering a space | "phòng chờ" (waiting room), lobby, waiting room |
| `Member` | thành viên | A user who belongs to a space, with a `role` | participant |
| `Role` | vai trò | `owner` ("chủ xóm"), `admin` ("quản lý"), `member` ("thành viên"), `guest` ("khách") | moderator |
| `Invite` | lời mời | A link or code to enter a space | |
| `Visibility` (of a space) | công khai / giới hạn / riêng tư | `public`: shown in "Khám phá" (Explore). `unlisted` (label: "Giới hạn", not shown in Explore, anyone with the link of the xóm can enter): entry only with the link. `private`: only invited people. How to join a xóm: `JoinPolicy` |
| `JoinPolicy` | chính sách vào xóm | `open` (join by yourself) or `approval` (must be approved); only for `public`/`unlisted` xóm (`02-domain.md` §2.3) | | |
| `JoinRequest` | yêu cầu tham gia | A person's request to join an `approval` xóm. States `pending` (awaiting approval) · `approved` · `rejected` · `cancelled`. One `pending` request per xóm/person pair (`02-domain.md` §2.3) | | |
| `Space.timezone` | múi giờ xóm | IANA time zone name (`TimeZone`) used for the xóm's days and weeks; taken from the creator's effective time zone at creation. `timezone_changed_at` stores the owner's latest change request (`02-domain.md` §6.5) | |
| `TimeZone` | múi giờ | Schema shared by `UserSettings.timeZone` and `Space.timezone`: a name from the fixed list `TIMEZONES` or an alias from `TIMEZONE_ALIASES`, turned into the canonical name. Unknown names are rejected | |
| `pending_timezone`, `timezone_effective_at` | múi giờ đang chờ hiệu lực | Pair of `spaces` columns: the new choice and the next 00:00 in the old time zone; both null or both set. Stored in the DB only, not yet a response field | |

Supporting names for `JoinRequest`: `JoinRequestState` (`pending`, `approved`, `rejected`, `cancelled`); `ResolveJoinRequestRequest` takes `decision` (`approved`/`rejected`); `joinRequestId` is the request ID. The `join_requests` table is written by api. The DTO has `user` (UserSummary), `resolvedBy` (the ID of the person who resolved it, or null), `createdAt`, `resolvedAt`.

Internal event and notification kind `join.requested` / `join.resolved`: a new request / a request has ended. api emits the event, worker writes a notification for the Owner/Admins on a new request, and for the requester when it is approved or rejected. The payload uses `joinRequestId`, `userId`; the result adds `state`, `resolvedBy`.

## 3. People and characters

| Code | UI | Definition | Do not use |
|---|---|---|---|
| `User` | người dùng, tài khoản | A Xóm account | account, member (when talking about the account) |
| `handle` | tên người dùng | The `@an` identifier, unique, lowercase | username, slug (for a user) |
| `handleChangedAt` | — | UTC time of the user's last handle change; null until the first change after sign-up | |
| `displayName` | tên hiển thị | The name shown on the avatar and the profile | nickname |
| `guestExpiresAt` | thời điểm hết hạn của tài khoản khách | Absolute time after which a temporary guest User cannot authenticate; null for every other User | |
| `photoKey` | ảnh đại diện | The round photo on the profile, comments, lists | avatar, avatarUrl |
| `Affiliation` (`affiliation`) | trường học / nơi làm việc | One optional public user field naming a school or workplace, at most 80 characters | |
| `Skill` (`skills`) | kỹ năng | A public profile skill, at most 24 characters; a user has at most 8 skills with no case-insensitive duplicates | |
| `xpInLevel` | — | XP earned since the threshold for the current `userLevel` | |
| `xpToNextLevel` | — | XP needed to reach the next `userLevel`; null at the cap of level 99 | |
| `ProfileStreak` (`streak`) | chuỗi | Public streak summary `{ current, alive }`; `current` is zero when the streak is no longer alive | |
| `sharedSpaces` | xóm chung | The current spaces where both the profile viewer and the profile's user are members, ordered by the viewer's `space_members.created_at` descending; `lastVisitedAt` is null until visit timestamps are stored | |
| `lastVisitedAt` | — | The viewer's last visit time for a shared space in `Profile.sharedSpaces`, as an ISO 8601 UTC timestamp or null when unavailable | |
| `Avatar` | **nhân vật** | The human figure that walks around the map, representing a user in a space. `Avatar.human` is true for a real person; an NPC has it false or missing | player, character, sprite, chibi |
| `Look` | diện mạo | The configuration of the avatar's layers: `body` (bare body with eyes, three skin tones), `outfit` (clothing), `hair` (hair, may be absent). The editing screen is called **Diện mạo**, the tab of owned items is called **Bộ sưu tập** | outfit (for the whole set), skin (for the whole set), "tủ đồ" (wardrobe; easily confused with the document cabinet) |
| `LookLayer` | lớp | One of the three layers of the appearance (`body`, `outfit`, `hair`); each layer is a spritesheet stacked on the others in that order | part, slot |
| `LookPart` | lựa chọn của lớp | The part of the appearance in one layer: `{ itemKey, variant }` (`body` only has `itemKey`). `variant` is the number of the colour variant of the style, `"01"`, `"02"` …; each variant is a pre-coloured image file | part, slot |
| `UserSettings` | cài đặt tài khoản | Settings stored on the server, following the account to every device (table `user_settings`) | preferences, config |
| `MemberSettings` | cài đặt trong xóm | The settings of a user in a space (notifications, pin), stored with `space_members` | |
| `DeviceSettings` | cài đặt thiết bị | Settings stored only in the browser: camera, mic, speaker, background blur, background image, video quality, volume | local settings |
| `CameraBackground` | nền camera | What is behind the person in their own camera: blur (`backgroundBlur`) or an image (`backgroundImage`), processed on their machine. UI labels: "Làm mờ nền", "Ảnh nền" | virtual background |
| `Presence` | trạng thái | `online` · `away` (no activity > 10 minutes) · `busy` (set by yourself, do not disturb) · `offline`. With an `activity` if there is one, for example `focusing`. UI labels: "Trực tuyến", "Vắng mặt", "Bận", "Ngoại tuyến" | status (bare), availability |
| `PresenceStore` | — | The port world uses to write and read the temporary per-space `Presence` in Redis | |
| `Emote` | biểu cảm | A Microsoft Fluent Emoji 3D image shown above the avatar's head for 3 seconds. Keys (`EMOTE_KEYS`, keys 1–6): `wave` 👋, `heart` ❤️, `laugh` 😂, `thumbs_up` 👍, `thumbs_down` 👎, `party` 🎉 | reaction (reserved for posts) |
| `Bubble` | bong bóng | A zone/space chat message shown briefly above the avatar's head | |

## 4. Items, shop and economy

| Code | UI | Definition | Do not use |
|---|---|---|---|
| `Item` | món | A row in the catalog, with a static `itemKey`. `kind`: `furniture` (placed in a space) or `wearable` (worn by an avatar) | product, asset (for an item) |
| `ItemFunction` | công dụng | A `furniture` item with a function: `whiteboard`, `note_board`, `calendar`, `cabinet`, `radio`, `projector`, `fame_board`, `recorder`, `mascot`. Without a `function` it is decoration | |
| `SpaceItem` | đồ vật | An item placed on the map of a space. Includes both the items that come with the template (`builtin: true`) and bought items | map object, prop, object, placement |
| `TableTennisTable` | bàn bóng bàn | A built-in map item whose stable object key identifies it within a space. | |
| `TableTennisMatch` | trận bóng bàn | A casual two-person match. A seat is one end of the table (`north` or `south`). | |
| `TableTennisSpectator` | người xem bóng bàn | A member watching a match in their own space without a seat or control of play. Up to eight per table. Spectators see both players’ display names but receive no player IDs or rematch votes. | extra player |
| `Npc` | NPC | A World-controlled resident. Mây is the first resident. No login, membership, DM, media, rewards or seat furniture. | bot account |
| `NpcKey` | NPC | Stable resident identifier. `an` (An, reception), `muc` (Mực, librarian), `may` (Mây, entertainment). | display name |
| `NpcProposal` | xác nhận sự kiện | Private calendar preview subject to regular member confirmation and authorization. | |
| `NpcQuiz` | đố vui | A five-question private quiz with server-side answers. | |
| `search_documents`, `get_document_info`, `read_document` | tài liệu | Librarian tool names for uploaded files. The domain entity remains File. | |
| `NpcMemory` | ký ức | A versioned fact for one member, space, NPC and kind. | chat archive |
| `TableTennisPractice` | tập bóng bàn | A skippable local exercise using the table tennis rules. It has no seat or live match. | practice match |
| `ItemPlacement` | — | Where an item is placed: `floor` (on the floor) or `wall` (hung on a wall; the footprint is the floor row next to the foot of the wall) | |
| `collider` | va chạm | The list of blocking shapes of a `SpaceItem`, per state: `default` and named states (v1 only has `open`). A state without its own shapes uses `default`. Shapes: `rect`, `poly`, `circle` | hitbox (bare), blocker |
| `interact` | vùng tương tác | The list of non-blocking shapes of a `SpaceItem`; in v1 they are only drawn, stored and used to let a door open by itself when someone comes near | trigger (for the region), hotspot |
| `trigger` | kiểu kích hoạt | A field of `SpaceItem` for the `interact` shapes: `auto` (takes effect when the character's feet are inside the region) or `press` (inside the region and the interaction key is pressed); default `auto`. `auto` runs for doors; `press` runs for the whiteboards, camera and the meeting room A bookshelf of `team_office`, which opens the document cabinet (key **E**) | |
| `sortY` | đường sắp xếp | The depth line of a `SpaceItem` (like Godot's `y_sort_origin`); absent means it is computed from the lowest visible bottom | depthY, zIndex (for this) |
| `stored` / `storedAt` | **kho xóm** | A SpaceItem taken off the map and not yet placed again (`tx`, `ty` null). Built-in items (`builtin`) cannot be stored | inventory, "kho" (storage, bare) |
| `UserItem` | đồ của tôi | A `wearable` item that the user owns | inventory item |
| `Coin` (`currency: 'coin'`; amount: `coins`) | **Xu** | The money in Xóm, earned from activity, not bought with real money | `xu` in code; "coin", "point" in the UI |
| `XP` (`currency: 'xp'`) | điểm kinh nghiệm | Comes together with Xu, cannot be spent, decides the user's level | |
| `Fund` | **quỹ xóm** | The shared Xu wallet of a space (`Wallet` with `owner: 'space'`) | "quỹ phòng" (room fund), treasury |
| `Wallet` | ví | The balance of one owner (user or space) in one currency | balance (for the whole wallet) |
| `LedgerEntry` | dòng sổ | One credit/debit, append-only, with an `idempotencyKey` | transaction (bare) |
| `RewardReason` | lý do thưởng | `focus`, `gathering`, `thanks`, `collab_contribution`, `file_shared`, `meetup_hosted`, `meetup_on_time`, `streak`, `quest` | |
| `UserLevel` | cấp | The user's level, computed from XP | rank |
| `SpaceLevel` | **cấp xóm** | Level 1–4 of a space, computed from the total Xu ever contributed to the fund | "cấp phòng" (room level), boost |
| `Stars` | sao xóm | A 1–5 star score of a space from `utility` and `scenery` | rating |
| `Purchase` | mua | The action that debits the fund or a wallet and creates a `SpaceItem` or `UserItem` | order |
| `RadioDisc` | đĩa nhạc | A curated premium radio recording sold for Xu, with a separate short preview | Uploaded track |
| `RadioDiscUnlock` | đĩa nhạc đã mua | A permanent xóm-level entitlement to play a premium disc | Personal ownership |
| `Vote` | bình chọn | Members approve a large purchase from the fund or the opening of a construction project. `VoteState`: `open` · `passed` · `rejected` · `expired` · `cancelled` | poll (for buying items) |
| `Shop` | cửa hàng | The screen for buying items (with the xóm fund or your own wallet) | store, market |
| `FundLedger` | sổ quỹ | The list of ledger entries of the xóm fund, visible to everyone | |

## 5. Activities and gamification

| Code | UI | Definition | Do not use |
|---|---|---|---|
| `FocusSession` | **phiên tập trung** | One stretch from when a user presses "Bắt đầu tập trung" (Start focusing) until they stop. Free length, may follow a rhythm | pomodoro (for the whole session), study session |
| `FocusRhythmSegment` | | Part of a focus session that follows one rhythm and cycle anchor | |
| `Rhythm` | nhịp | How time is divided: `free`, `25_5`, `50_10`. The UI shows "25/5 (Pomodoro)" | timer mode |
| `ZoneRhythm` | **nhịp chung** | A rhythm that runs shared for the whole zone; the server keeps the start mark, whoever wants to joins in | group pomodoro, shared timer |
| `FocusCheck` | hỏi thăm | The question "Vẫn đang tập trung chứ?" (Still focusing?) about once every 60 minutes | AFK check, heartbeat (for this) |
| `ZoneVisit` | — | One stay of an avatar in a zone, from entering to leaving. The base data for gatherings and attendance | study_session |
| `Gathering` | **tụ họp** | A period in which ≥ 3 members are in the same zone for ≥ 30 minutes, doing anything. Computed by the worker | study group session, "phiên nhóm" (group session) |
| `Meetup` | **sự kiện** | An entry on the "Lịch" (Calendar): a meeting, work, fun… with a time and a hosting zone. Can repeat; each repetition is an **occurrence** (`occurrence`) | event, calendar event, "hẹn phiên" (session appointment) |
| `ActiveMeetup` | sự kiện đang diễn ra / sự kiện riêng | A live `Meetup` holding a zone, as one receiver may see it over realtime. `title` and `hostId` are null for people without `meetup.view`, shown as "Sự kiện riêng" (Private event) | |
| `MeetupException` | — | The changes made to one `occurrence` of a repeating `Meetup` ("only this one"): the fields that differ from the series, or its cancellation. It shares the RSVPs of the series | |
| `MeetupRsvpCounts` | — | The number of meetup responses for each answer: `yes`, `maybe` and `no` | |
| `MeetupStatus` | sắp diễn ra / đang diễn ra / đã xong / đã huỷ | `upcoming` · `live` · `ended` · `cancelled`, computed from the time and `cancelledAt` | |
| `MeetupKind` | loại sự kiện | `meeting`, `work`, `fun`, `other` | |
| `Rsvp` | trả lời | `yes` ("tham gia", attending), `maybe` ("có thể"), `no` ("không") | |
| `meetup.rsvp_changed` | — | BusEvent published by api after an RSVP is saved, with the updated `MeetupRsvpCounts` | |
| `meetup:rsvp_changed` | — | Realtime message sent by world to the whole space when `MeetupRsvpCounts` change | |
| `Attendance` | có mặt | People who actually entered the hosting zone during the event time, computed from `ZoneVisit` | check-in |
| `Thanks` | cảm ơn | One user thanks another (may attach a file) | like, kudos |
| `Streak` | chuỗi | The number of consecutive days with activity. "Chuỗi của tôi" (My streak) (there is only the personal streak; the pair streak has been dropped) | |
| `StreakFreeze` | phiếu nghỉ | Keeps the streak when one day is missed | |
| `Quest` | nhiệm vụ | A goal with a reward. `scope`: `user` · `space`. `kind`: `weekly` · `build` | challenge, boss |
| `Build` | **công trình** | A Quest with `kind: 'build'` of a space: gather enough Xu and the kinds of contribution to open an area. When all goals are met it opens by itself, with no step to claim a reward | "dự án xây dựng chung" (shared building project), project |
| `BuildContribution` | góp công trình | One contribution of Xu to a construction project, `source`: `self` (own wallet) or `fund` (xóm fund, owner/admin) | donate |
| `Garden` / `Tree` | vườn / cây | Each focus session ≥ 25 minutes plants one tree in the space's garden | |
| `Mascot` | linh vật | A SpaceItem with `function: 'mascot'` (a cat by default), whose mood follows how busy the space is | pet, cat (in code) |
| `Guestbook` | sổ lưu bút | Notes that guests leave in a public space | |
| `Recap` | tóm tắt | A post generated automatically after a gathering, an event or a long focus session; the user edits it before posting | session summary |
| `Wrapped` | Xóm Wrapped | The end-of-term summary of a user and a space | |

Dropped for good, do not reuse: Boss (exam season), Train, Pixel wall, Pomodoro as the unit for computing rewards, "people nearby" chat.

## 6. Collaboration, documents, communication

| Code | UI | Definition | Do not use |
|---|---|---|---|
| `CollabDoc` | — | A Yjs document, `kind`: `board` or `note`. Name: `space/{spaceId}/{kind}/{collabDocId}` | document, doc (bare) |
| `CollabRewardUpdate` | — | An authenticated Yjs update and its server timestamp, stored with its CollabDoc so the worker can verify contribution rewards. | |
| `Board` | bảng trắng | The physical whiteboard: a `whiteboard` SpaceItem. It shows one `BoardPage` at a time (`space_items.board_page_id`) | canvas, whiteboard doc |
| `BoardPage` | trang bảng trắng | CollabDoc `kind: 'board'`, drawn with Excalidraw. A page belongs to the xóm, not to one Board: it is saved in `board_pages`, can be shown on any Board of the xóm, and is on at most one Board at a time. Name: `space/{spaceId}/board/{boardPageId}`. In the UI: "Trang" | page (bare), canvas, scene |
| `WhiteboardLibrary` | thư viện hình | The Excalidraw Library of a xóm: one list of `LibraryItem` (reusable shapes) shared by every Board of that xóm, stored by api in `whiteboard_libraries` and replaced as a whole with a `version` check. Not a Yjs document | library (bare, it is also the Excalidraw word), shapes list |
| `Note` | ghi chú | CollabDoc `kind: 'note'`, written with Tiptap | document |
| `File` | **tài liệu** | A file uploaded by users (PDF, image, Office…), stored in R2 | document, attachment (when talking about the record) |
| `Cabinet` | **tủ tài liệu** | SpaceItem `function: 'cabinet'`, present in the lobby from the start, holds every file of the space; in `team_office` the meeting room A bookshelf also opens it | drive, library, "tủ sách" (bookshelf), "kệ tài liệu" (room shelf, removed 13/12/2026) |
| `RadioRepeatMode` | chế độ lặp | Shared playback mode: `all` (default), `one`, or `off` | |
| `RadioControl` | điều khiển radio | Track selection, next track, repeat mode or seek intent submitted to World | |
| `RadioDiscTrack` | đĩa nhạc trong danh sách phát | A Radio playlist entry referencing a disc owned by the xóm, with its own track ID | private upload |
| `RadioTrack` | bài nhạc riêng | A private audio file an Owner/Admin uploaded for the xóm radio, stored in `radio_tracks` and R2; it plays only after the server has verified its duration | song, upload (bare) |
| `RadioPlaylist` | danh sách phát | The ordered list the xóm radio plays: the bundled track first, then the xóm's `RadioTrack`s in Owner/Admin order. `playlistRevision` counts its changes; World sends it in the radio state | queue |
| `ChatChannel` | kênh | `space` (whole xóm), `zone` (room), `dm` (direct message) | proximity chat, nearby |
| `ChatMessage` | tin nhắn | One message in a channel | message (bare), chat (for one message) |
| `ChatMessageV2Dto` | — | REST v2 history representation of a `ChatMessage`, with ordered `fileIds` and `chatImageIds` lists | |
| `DmThreadV2` | — | REST v2 direct-message thread representation, whose last message uses `ChatMessageV2Dto` | |
| `ChatImage` | ảnh trong tin nhắn | Verified private Room or DM image (`chatImageId`) bound to one `ChatMessage` and its send-time audience; never a cabinet `File` | |
| `fileIds` | — | Ordered list of up to five cabinet `File` IDs attached to a `ChatMessage` in the `space` channel | `fileId` (for chat attachments) |
| `chatImageIds` | — | Ordered list of up to five private `ChatImage` IDs attached to a `ChatMessage` in the `zone` or `dm` channel | `chatImageId` (for chat attachments) |
| `mentions` | nhắc tên (@) | The validated user IDs mentioned by a ChatMessage; the message text keeps the readable `@name` form | |
| `mentionAll` | nhắc tất cả (@all) | Whether a ChatMessage mentions everyone who can see it; only Owner/Admin may use it in space or zone channels | |
| `Post` | bài đăng | A post on the feed; `kind`: `text` or `recap` | status, story |
| `PostAudience` | người xem | Who can read a post: `members` (xóm members) · `public` · `followers` · `friends` (`02-domain.md` §5.1) | visibility (reserved for xóm), privacy |
| `Comment` | bình luận | A comment under a post, meetup or file | reply |
| `Reaction` | cảm xúc | An icon dropped on a post or comment | like, emote |
| `ReactionSummary` | tổng hợp cảm xúc | The number of distinct people who reacted to a post or comment and up to two of their display names | |
| `Follow` | theo dõi | Following a user or a space | subscribe |
| `Feed` | bảng tin | The list of posts from what you follow | timeline, newsfeed |
| `Notification` | thông báo | One notification for one user | alert, notify (for the record) |
| `notification.push_requested` | — | A push-only dispatch signal; `pushDeliveryId` is stable across retries and is sent as the browser notification id | |
| `PushDeliveryId` (`pushDeliveryId`) | — | Stable identifier for one push delivery, including when no `Notification` row exists | |
| `WebPushPayload` | — | The Web Push JSON for a notification: `pushDeliveryId`, `kind`, `title`, `body`, `url` and the notification's `data` | |
| `knock` | có người xin vào | Notification that someone asks to enter the locked room you are in (`02-domain.md` §6.4) | |
| `mention` | nhắc tên (@) | Notification that you were mentioned in a chat message (`02-domain.md` §6.4) | |
| `weekly_digest` | tóm tắt tuần | Weekly summary of the xóm's activity, sent by email (`02-domain.md` §6.4) | |
| `PushSubscription` | — | The Web Push subscription of one browser | |
| `Report` | báo cáo | A violation report on a user, message, post, file… `ReportState`: `open` · `resolved` · `dismissed` | flag, complaint |
| `SpaceBan` | cấm khỏi xóm | A user banned from a space by the Owner/Admin; cannot come back with an invite | kick (that is removal, and the person can come back) |

### UI parts (details: `10-ui.md`, `11-screens.md`)

| Code | UI | Definition | Do not use |
|---|---|---|---|
| `Hud` | — | The interface layer floating over the map while inside a xóm | overlay (bare) |
| `Dock` | thanh điều khiển | The button bar at the bottom: mic, camera, share, emote, map ping, focus, chat, people, cabinet, calendar, shop | toolbar, control bar |
| `Minimap` | bản đồ nhỏ | The scaled-down map in a corner | |
| `MapPing` | ping bản đồ | A temporary question mark at a map point, shown only in that room. Not a movement command, emote, or player target. | |
| `Overview` | xem toàn cảnh | The farthest zoom level, avatars become dots | world map |
| `EditMode` | chế độ chỉnh đồ vật | The mode for placing, rotating and storing items (permission `item.place`) | build mode (easily confused with construction projects) |
| `GoTo` | đi tới | The button that makes the avatar walk by itself to a zone or a person | teleport (bare) |
| `Minutes` | biên bản | A note generated after a meeting | |

## 7. Realtime, media, infrastructure

| Code | UI | Definition | Do not use |
|---|---|---|---|
| `Message` | — | One unit sent over WebSocket, with a `type` field | event, packet |
| `Unstuck` (`avatar:unstuck`) | **Đổi vị trí** | A request for the server to move the avatar to a free spawn position in the lobby; the client sends no coordinates | teleport |
| `Tick` | — | One simulation step of the world (15 times/second) | frame |
| `Snapshot` | — | The whole state of a space, sent once on entry | full state |
| `Delta` | — | The changed part, sent every tick (`avatars:delta`) | update (bare), state:delta |
| `Connection` | — | One WebSocket connection of one tab | socket session |
| `ConnectionToken` | — | A short-lived token issued by api to open a WebSocket to the world | ws ticket |
| `shortId` | — | A small integer the world assigns to each avatar in a space to keep `avatars:delta` compact | index, slot |
| `clientMsgId` | — | An id generated by the client for messages that need an ack; the server answers `message:acked` or `message:rejected` | requestId (for WS) |
| Redis keys | — | `zonelock:{zoneId}`, `knock:{zoneId}:{userId}`, `zonepass:{zoneId}:{userId}`, `cap:{userId}:{yyyymmdd}:{reason}`, `pubsub:user:{userId}`, `pubsub:space:{spaceId}`. Full list: `06-data.md` §5 | |
| `RateLimitRule` / `distinctBy` / `onLimit` | — | Structured API endpoint limit. `distinctBy: 'email'` on an IP rule counts each normalized email digest once per window. `onLimit: 'continue'` lets an endpoint return its normal response when an email rule is exceeded | |
| `world` (app) | — | The app `apps/world`: the server that holds and simulates the living world of each xóm over WebSocket. The browser side that draws it is `packages/world-view` (Phaser) | gateway (easily confused with API gateway), game server |
| `SpaceSim` | — | The pure simulator in `packages/core` for one space: positions, collision, zones | RoomSim, world sim |
| `DoorGate` | — | A function in `packages/core/src/sim` asking "may this door be opened for this person"; `syncDoors` asks the registered gates one by one, and the first gate that refuses keeps the door closed. Three gates exist already: area, room lock, zone access permission | door rule, door check |
| `DoorGateVerdict` | — | The result of a `DoorGate`: `{ open: true }` or `{ open: false, reason }` | door result |
| `areaKey`, `zoneKey` (of `MapDoor`) | — | The bindings of a door in the map data: `areaKey` is the key of the area whose gate holds the door (or `null`), `zoneKey` is the `mapKey` of the zone the door leads into (or `null`). The data generation tool derives them once from the export file; running code does not guess them again from geometry | door link, door zone id |
| `MediaRoom` | — | A LiveKit room. Names: `space-{spaceId}` (proximity) and `zone-{zoneId}` | room (bare) |
| `MediaToken` | — | A LiveKit token signed by the server for one user into one media room | ticket (bare) |
| `Track` | — | An audio, video or screen share stream | stream (bare) |
| `publishing` (`media:set_publishing`, `media:publishing_changed`) | — | Whether a user has a microphone, camera or screen share on, as the client reports it to world and world keeps it on the `Avatar`; clients join a `MediaRoom` only while someone in their group is publishing (spec/04 §8 Media) | live, on air, broadcasting |
| `Recording` | **bản ghi** | A recording of one zone made by a `recorder` item (F-MED-11): cameras, microphones and screen shares of `zone-{zoneId}` in the speaker view of the `RecordingLayout`, stored in R2 and kept 30 days. Status: `pending` (waiting up to 60 seconds for answers) → `recording` (REC light) → `processing` → `ready` or `failed`; `cancelled` when it never started. End reasons (`RECORDING_END_REASONS`): `stopped`, `emptied`, `time_limit` (World stopped it at 2 hours), `limit_reached` (LiveKit ended it early with `LIMIT_REACHED` and the MP4 is playable), `requester_left` (the requester left the zone before REC), `failed`; `declined` and `expired` only appear on rows from before 21/12/2026 | video (bare), record |
| `RecordingConsent` | **đồng ý ghi hình** | The answer of one real person (`Avatar.human`) in the zone, or of a newcomer, to a `Recording` (`recorder:consent`). Someone who refuses is moved just outside the zone and the recording goes ahead; no answer within 60 seconds counts as consent; a newcomer who refuses stays outside | permission (bare) |
| `RecordingLayout` | **trang ghi** | The web page `/recording-layout?recordingId=…` that LiveKit Egress records, joined to the zone room with the `url` and `token` that Egress adds: a speaker view where the shared screen, or else the loudest speaker, fills the main frame and the other people form a strip of at most 4 cameras with "+N người khác" | composite, template |
| `Egress` | — | LiveKit Egress: the LiveKit service that writes a media room to a file; the `Recorder` port starts and stops it, and its `egress_ended` webhook finishes a `Recording`. Outcomes (`EGRESS_OUTCOMES`): `complete`, `failed`, `limit_reached` | export, stream out |
| `AccessToken` / `RefreshToken` | — | A 15-minute JWT / the refresh token in an httpOnly cookie | session |
| `BusEvent` | — | An internal event between services over `EventBus` (Redis Streams) | message, job |
| `UserTopic` | — | A pub/sub topic for one user's realtime messages, named `pubsub:user:{userId}` in Redis; every world process with that user's open connections subscribes while they are present | local DM route |
| `Job` | — | Background work through `JobQueue` (calendar reminders, file cleanup…) | task |
| `Port` / `Adapter` | — | An interface in `packages/core/ports` and its implementation in `packages/adapters` | provider (bare), driver |
| `Logger` | — | Port for operational logging, passed by the app into use cases that log | |

## 8. Entity catalogue

The table names are official; column details are in `packages/db`, business details in `spec/02-domain.md`.

| Group | Tables (Postgres) | Notes |
|---|---|---|
| Identity | `users`, `user_settings`, `auth_identities`, `refresh_tokens`, `login_tokens`, `connection_tokens` | The profile lives directly in `users` (handle, display_name, photo_key, bio, look) |
| Social | `follows`, `posts`, `comments`, `reactions`, `notifications` | `follows.target_kind`: `user` · `space` |
| Space | `spaces`, `space_members` (with a `settings` jsonb column),  `space_invites`, `join_requests`, `space_areas`, `zones`, `zone_access` | `zones` stores the settings of a zone per space (the zone is drawn in the template) |
| Items | `items`, `space_items`, `user_items` | `items` is the catalog, seeded from the repo |
| Economy | `wallets`, `ledger_entries`, `wallet_changes`, `item_purchase_publications`, `reward_examinations`, `votes`, `vote_ballots`, `radio_discs`, `radio_disc_unlocks` | |
| Activity | `focus_sessions`, `zone_visits`, `gathering_checks`, `gatherings`, `gathering_members`, `thanks`, `streaks`, `quests`, `quest_progress`, `quest_participants`, `trees`, `guestbook_entries` | |
| Calendar | `meetups`, `meetup_rsvps`, `meetup_attendance` | |
| Collaboration | `collab_docs`, `collab_reward_updates`, `board_pages`, `whiteboard_libraries`, `files`, `file_opens`, `chat_messages`, `chat_message_files`, `chat_images`, `chat_message_images` | |
| Media | `recordings`, `radio_tracks` | Recordings of the recorder (F-MED-11); private radio uploads (#322) and owned disc entries |
| Moderation, push notifications | `reports`, `space_bans`, `push_subscriptions` | `reports` is polymorphic by `target_kind` |

Redis: `presence:{spaceId}`, `feed:{userId}`, `cap:{userId}:{yyyymmdd}:{reason}`, `ratelimit:*`, `rhythm:{zoneId}`, stream `bus:activity` (and `bus:activity:dead` for events whose delivery failed 5 times).

## 9. Old names → new names

When you meet an old name in documents or code, rename it according to this table.

| Old (PRD v1, docs v2) | New |
|---|---|
| `player:move`, `player:status` | `avatar:move`, `presence:set` |
| `state:delta` | `avatars:delta` |
| `zone:enter` / `zone:granted` | keep `zone:entered` (server reports) + `media:granted` (with the token) |
| `room:item_placed` / `item_moved` | `item:placed` / `item:moved` |
| `map:chunk_unlocked`, `chunk:*`, `space_chunks` | `area:unlocked`, `area:*`, `space_areas` |
| `pomodoro:start`, `heartbeat` (input measuring) | `focus:start`, `focus:stop`, `focus:check` (input measuring dropped) |
| `study_sessions` | `zone_visits` + `gatherings` + `focus_sessions` |
| `documents` (PRD v1) | `collab_docs` |
| `map_objects` | `space_items` with `builtin: true` |
| `events`, `rsvps` (PRD v1), "Hẹn phiên" | `meetups`, `meetup_rsvps` |
| `garden_trees` | `trees` |
| `space_files` | `files` |
| "Quỹ phòng", "cấp phòng" (room fund, room level) | "Quỹ xóm", "cấp xóm" (xóm fund, xóm level) |
| "Dự án xây dựng chung" (shared building project) | "Công trình" (construction project) (`Build`) |
| "Phiên học nhóm", "học nhóm" (group study session, group study) | "Tụ họp" (gathering) (`Gathering`) |
| "Chuỗi học" (study streak) | "Chuỗi" (streak) |
| "Phòng chờ" (waiting room, before entering) | "Kiểm tra thiết bị" (device check) (`Prejoin`) |
| `RoomSim`, `core/room`, `core/pomodoro` | `SpaceSim`, `core/sim`, `core/focus` |
| "Vườn tập trung" (focus garden) | "Vườn" (garden) |
| "Boss mùa thi", "Đoàn tàu học", "Bức tường pixel" (exam season boss, study train, pixel wall) | Dropped |
