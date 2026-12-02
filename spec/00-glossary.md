# 00 · Bộ tên chuẩn (glossary)

> **Nguồn sự thật về tên gọi.** Mọi code, schema, message, tài liệu và chữ trên giao diện dùng đúng các tên ở đây.
> Muốn thêm hoặc đổi tên: sửa file này trước, trong cùng PR với code.
> Cột "Không dùng" là danh sách cấm: reviewer và agent thấy tên đó thì sửa.

## 1. Quy tắc đặt tên

| Chỗ | Quy tắc | Ví dụ |
|---|---|---|
| Code (TS, Go, Python…) | Tiếng Anh. Kiểu: `PascalCase`; biến, trường: `camelCase` | `SpaceItem`, `zoneId` |
| Giao diện | Tiếng Việt có dấu, theo cột "UI" bên dưới | "Phòng", "Quỹ xóm" |
| Bảng Postgres | `snake_case`, số nhiều; cột `snake_case` | `space_items.placed_by` |
| JSON (REST và realtime) | `camelCase`, giống TS | `{ "spaceItemId": "…" }` |
| Message realtime | `entity:verb`. Client gửi: động từ mệnh lệnh. Server gửi: quá khứ hoặc danh từ trạng thái | `chat:send` → `chat:message`; `space:snapshot` |
| Event nội bộ (EventBus) | `entity.pastTense` | `focus.ended`, `item.purchased` |
| REST path | danh từ số nhiều, `kebab-case`, lồng tối đa 2 cấp | `/spaces/:spaceId/meetups` |
| Khoá Redis | `entity:{id}:thing` | `presence:{spaceId}` |
| Layer và object trong Tiled | `kebab-case`; tiền tố cho layer đặc biệt | `area:terrace`, `zone:meeting-a` |
| File asset | `kebab-case`, không dấu | `hair-bob-brown.png` |
| ID | UUIDv7 dạng chuỗi; trường tham chiếu là `<entity>Id` | `meetupId` |
| Khoá tĩnh (catalog, template) | `snake_case`, ổn định mãi mãi | `item: fame_board`, `template: team_office` |
| Thời gian | REST: ISO 8601 UTC. Realtime: `t` = epoch ms theo giờ server. DB: `timestamptz`. "Ngày" (giới hạn, chuỗi): theo múi giờ của user (luật cá nhân) hoặc của xóm (luật của xóm), xem 02 §6.5 | |
| Toạ độ | `x, y` = pixel thế giới (số nguyên). `tx, ty` = toạ độ ô. 1 ô = 32px | |
| Hướng | `dir: 'down' \| 'left' \| 'right' \| 'up'` | |

Cấm dùng từ trơn dễ hiểu nhầm. Luôn ghi rõ:

| Từ trơn | Dùng thay |
|---|---|
| `room` | `zone` (phòng trên bản đồ) hoặc `mediaRoom` (phòng LiveKit) |
| `event` | `meetup` (sự kiện trên lịch), `message` (đơn vị realtime) hoặc `busEvent` (event nội bộ) |
| `session` | `focusSession`. Đăng nhập dùng `refreshToken`; kết nối WebSocket dùng `connection` |
| `message` (cho chat) | `chatMessage` |
| `document` | `collabDoc` (Yjs) hoặc `file` (tệp tải lên) |
| `object` (cho thứ trên bản đồ) | `spaceItem` |
| `player`, `character` | `avatar` |
| `avatarUrl` | `photoKey` (ảnh đại diện) |

## 2. Sản phẩm và không gian

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| — | **Xóm** (viết hoa) | Tên sản phẩm | |
| `Space` | **xóm** | Một thế giới 2D riêng của một nhóm (lớp, CLB, team, nhóm bạn). Có bản đồ, thành viên, quỹ, cấp | world, server, workspace, room |
| `Template` | mẫu xóm | Bộ bản đồ Tiled vẽ sẵn để tạo space (`template: team_office`). Tĩnh, nằm trong repo | map preset |
| `Map` | bản đồ | File Tiled JSON của template, gồm layer, area, zone, item gốc | level, world map |
| `MapLayer` | — | Tên layer Tiled cố định: `floor`, `floor-decor`, `walls`, `wall-decor`, `decor`, `items`, `over`, `collision`, `zones`, `spawns`. `decor` là đồ cố định của bản đồ, **không** phải SpaceItem. Tiền tố object: `zone:`, `door:`, `stage:`, `label:`. Chi tiết: `12-world.md` | |
| `minLevel` | — | Thuộc tính Tiled: phần bản đồ chỉ hiện từ cấp xóm này | |
| `Area` | khu | Phần bản đồ mở khoá dần. Group layer Tiled `area:<key>`; trạng thái ở `space_areas`. Khu chưa mở phủ hình **công trường** | chunk, expansion, region |
| `Zone` | **phòng** | Vùng có ranh giới trên bản đồ. Ai đứng trong cùng zone thì nghe nhau, chat chung, thấy kệ chung. Object Tiled `zone:<key>`; mỗi space đặt `name` riêng cho zone ("Phòng Giải tích") | room, region, khu |
| `ZonePrivacy` | công khai / riêng tư | `open`: thành viên nào cũng vào được. `private`: chỉ người có trong `zone_access` | |
| `ZoneLock` | **khoá phòng** | Trạng thái tạm thời của một zone `open` đang có người: người ngoài không vào thẳng được mà phải xin vào. Tự mở khi người cuối cùng rời zone | lock (trơn), private (đó là cài đặt lâu dài) |
| `Knock` | **xin vào** | Yêu cầu vào một zone đang khoá; người trong zone chấp nhận hoặc từ chối | join request, gõ cửa (trong code) |
| `ZoneMode` | trò chuyện / yên lặng / sân khấu | `talk`: cả zone nghe nhau. `quiet`: chỉ chat, không mic. `stage`: chỉ người trên sân khấu nói | |
| `Proximity` | lại gần | Ngoài mọi zone, âm thanh và video tự nối khi hai avatar ở gần nhau | nearby chat |
| `Lobby` | sảnh | Khu đầu tiên của mọi template, nơi avatar xuất hiện | spawn |
| `Prejoin` | kiểm tra thiết bị | Màn hình chọn camera và mic trước khi vào space | phòng chờ, lobby, waiting room |
| `Member` | thành viên | Một user thuộc một space, có `role` | participant |
| `Role` | vai trò | `owner` (chủ xóm), `admin` (quản lý), `member` (thành viên), `guest` (khách) | moderator |
| `Invite` | lời mời | Link hoặc mã để vào space | |
| `Visibility` (của space) | công khai / không liệt kê / riêng tư | `public`: hiện ở Khám phá. `unlisted` (nhãn: "Chỉ ai có link"): có link mới vào. `private`: chỉ người được mời. Vào xóm thế nào: `JoinPolicy` |
| `JoinPolicy` | chính sách vào xóm | `open` (tự vào) hoặc `approval` (phải duyệt); chỉ với xóm `public`/`unlisted` (`02-domain.md` §2.3) | | |
| `JoinRequest` | yêu cầu tham gia | Yêu cầu vào xóm `approval` của một người. Trạng thái `pending` (chờ duyệt) · `approved` · `rejected` · `cancelled`. Một yêu cầu `pending` cho mỗi cặp xóm/người (`02-domain.md` §2.3) | | |

## 3. Con người và nhân vật

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| `User` | người dùng, tài khoản | Một tài khoản Xóm | account, member (khi nói về tài khoản) |
| `handle` | tên người dùng | Định danh `@an`, duy nhất, chữ thường | username, slug (cho user) |
| `displayName` | tên hiển thị | Tên hiện trên avatar và hồ sơ | nickname |
| `photoKey` | ảnh đại diện | Ảnh tròn trên hồ sơ, bình luận, danh sách | avatar, avatarUrl |
| `Avatar` | **nhân vật** | Hình người đi lại trên bản đồ, đại diện cho một user trong một space | player, character, sprite, chibi |
| `Look` | diện mạo | Cấu hình các lớp của avatar: `body` (thân trần kèm mắt, ba tông da), `outfit` (trang phục), `hair` (tóc, có thể không có). Màn hình chỉnh gọi là **Diện mạo**, tab đồ đã sở hữu gọi là **Đồ của tôi** | outfit (cho cả bộ), skin (cho cả bộ), tủ đồ (dễ lẫn với tủ tài liệu) |
| `LookLayer` | lớp | Một trong ba lớp của diện mạo (`body`, `outfit`, `hair`), mỗi lớp là một spritesheet chồng lên nhau theo thứ tự đó | part, slot |
| `LookPart` | lựa chọn của lớp | Phần của diện mạo ở một lớp: `{ itemKey, variant }` (`body` chỉ có `itemKey`). `variant` là số biến thể màu của kiểu, `"01"`, `"02"` …, mỗi biến thể là một file ảnh vẽ sẵn màu | part, slot |
| `UserSettings` | cài đặt tài khoản | Cài đặt lưu ở server, đi theo tài khoản sang mọi máy (bảng `user_settings`) | preferences, config |
| `MemberSettings` | cài đặt trong xóm | Cài đặt của một user trong một space (thông báo, ghim), lưu cùng `space_members` | |
| `DeviceSettings` | cài đặt thiết bị | Cài đặt chỉ lưu trong trình duyệt: camera, mic, loa, làm mờ nền, chất lượng video, âm lượng | local settings |
| `Presence` | trạng thái | `online` · `away` (không có thao tác > 10 phút) · `busy` (tự đặt, không làm phiền) · `offline`. Kèm `activity` nếu có, ví dụ `focusing` | status (trơn), availability |
| `Emote` | biểu cảm | Hình ngắn hiện trên đầu avatar vài giây (👋 ❤️ 😂 …) | reaction (dành cho bài đăng) |
| `Bubble` | bong bóng | Tin chat zone/space hiện ngắn trên đầu avatar | |

## 4. Đồ vật, cửa hàng và kinh tế

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| `Item` | món | Một dòng trong catalog, `itemKey` tĩnh. `kind`: `furniture` (đặt trong space) hoặc `wearable` (avatar mặc) | product, asset (cho món) |
| `ItemFunction` | công dụng | Món `furniture` có chức năng: `whiteboard`, `note_board`, `calendar`, `cabinet`, `shelf`, `radio`, `projector`, `fame_board`, `recorder`, `mascot`. Không có `function` thì là đồ trang trí | |
| `SpaceItem` | đồ vật | Một món đã đặt trên bản đồ của một space. Gồm cả đồ có sẵn từ template (`builtin: true`) và đồ mua | map object, prop, object, placement |
| `ItemPlacement` | — | Món đặt ở đâu: `floor` (sàn) hoặc `wall` (treo tường; footprint là hàng sàn sát chân tường) | |
| `collider` | va chạm | Danh sách hình chặn đường của một `SpaceItem`, theo trạng thái: `default` và các trạng thái đặt tên (v1 chỉ có `open`). Trạng thái không có hình riêng thì dùng `default`. Hình: `rect`, `poly`, `circle` | hitbox (trơn), blocker |
| `interact` | vùng tương tác | Danh sách hình không chặn đường của một `SpaceItem`; ở v1 chỉ vẽ, lưu và dùng để cửa tự mở khi lại gần | trigger (cho vùng), hotspot |
| `trigger` | kiểu kích hoạt | Trường của `SpaceItem` cho các `interact`: `auto` (có hiệu lực khi chân nhân vật nằm trong vùng) hoặc `press` (nằm trong vùng và bấm phím tương tác); mặc định `auto`. Ở v1 chỉ chạy `auto` | |
| `sortY` | đường sắp xếp | Đường chiều sâu của một `SpaceItem` (như `y_sort_origin` của Godot); vắng nghĩa là tự tính từ đáy nhìn thấy thấp nhất | depthY, zIndex (cho việc này) |
| `stored` / `storedAt` | **kho xóm** | SpaceItem đã cất khỏi bản đồ, chưa đặt lại (`tx`, `ty` null). Đồ có sẵn (`builtin`) không cất được | inventory, kho (trơn) |
| `UserItem` | đồ của tôi | Món `wearable` mà user sở hữu | inventory item |
| `Coin` (`currency: 'coin'`; số lượng: `coins`) | **Xu** | Tiền trong Xóm, kiếm từ hoạt động, không mua bằng tiền thật | `xu` trong code; "coin", "point" trên giao diện |
| `XP` (`currency: 'xp'`) | điểm kinh nghiệm | Đi cùng Xu, không tiêu được, quyết định cấp của user | |
| `Fund` | **quỹ xóm** | Ví Xu chung của một space (`Wallet` với `owner: 'space'`) | quỹ phòng, treasury |
| `Wallet` | ví | Số dư của một chủ sở hữu (user hoặc space) theo một loại tiền | balance (cho cả ví) |
| `LedgerEntry` | dòng sổ | Một lần cộng/trừ, chỉ ghi thêm, có `idempotencyKey` | transaction (trơn) |
| `RewardReason` | lý do thưởng | `focus`, `gathering`, `thanks`, `collab_contribution`, `file_shared`, `meetup_hosted`, `meetup_on_time`, `streak`, `quest` | |
| `UserLevel` | cấp | Cấp của user, tính từ XP | rank |
| `SpaceLevel` | **cấp xóm** | Cấp 1–4 của space, tính từ tổng Xu từng góp vào quỹ | cấp phòng, boost |
| `Stars` | sao xóm | Điểm 1–5 sao của space từ `utility` (tiện ích) và `scenery` (cảnh quan) | rating |
| `Purchase` | mua | Hành động trừ quỹ hoặc ví và tạo `SpaceItem` hoặc `UserItem` | order |
| `Vote` | bình chọn | Thành viên duyệt một lần mua lớn từ quỹ hoặc mở công trình. `VoteState`: `open` · `passed` · `rejected` · `expired` · `cancelled` | poll (cho mua đồ) |
| `Shop` | cửa hàng | Màn hình mua đồ (quỹ xóm hoặc ví mình) | store, market |
| `FundLedger` | sổ quỹ | Danh sách dòng sổ của quỹ xóm, ai cũng xem được | |

## 5. Hoạt động và gamification

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| `FocusSession` | **phiên tập trung** | Một lần user bấm "Bắt đầu tập trung" tới khi dừng. Độ dài tự do, có thể theo một nhịp | pomodoro (cho cả phiên), study session |
| `Rhythm` | nhịp | Cách chia thời gian: `free` (tự do), `25_5`, `50_10`. UI hiện "25/5 (Pomodoro)" | timer mode |
| `ZoneRhythm` | **nhịp chung** | Một nhịp chạy chung cho cả zone, server giữ mốc bắt đầu, ai muốn thì nhập | group pomodoro, shared timer |
| `FocusCheck` | hỏi thăm | Câu "Vẫn đang tập trung chứ?" khoảng 60 phút một lần | AFK check, heartbeat (cho cái này) |
| `ZoneVisit` | — | Một lần avatar ở trong một zone, từ lúc vào đến lúc ra. Dữ liệu gốc cho gathering và điểm danh | study_session |
| `Gathering` | **tụ họp** | Khoảng thời gian ≥ 3 thành viên cùng ở một zone ≥ 30 phút, làm gì cũng được. Do worker tính | study group session, phiên nhóm |
| `Meetup` | **sự kiện** | Một mục trên Lịch: họp, làm việc, giải trí… có giờ, có zone tổ chức. Có thể lặp; mỗi lần lặp là một **lần** (`occurrence`) | event, calendar event, hẹn phiên |
| `MeetupStatus` | sắp diễn ra / đang diễn ra / đã xong / đã huỷ | `upcoming` · `live` · `ended` · `cancelled`, tính từ giờ và `cancelledAt` | |
| `MeetupKind` | loại sự kiện | `meeting` (họp), `work` (làm việc), `fun` (giải trí), `other` | |
| `Rsvp` | trả lời | `yes` (tham gia), `maybe` (có thể), `no` (không) | |
| `Attendance` | có mặt | Người thật sự vào zone tổ chức trong giờ sự kiện, tính từ `ZoneVisit` | check-in |
| `Thanks` | cảm ơn | Một user cảm ơn user khác (có thể kèm một file) | like, kudos |
| `Streak` | chuỗi | Số ngày liên tiếp có hoạt động. Chuỗi của tôi (chỉ có chuỗi cá nhân; đã bỏ chuỗi đôi) | |
| `StreakFreeze` | phiếu nghỉ | Giữ chuỗi khi lỡ một ngày | |
| `Quest` | nhiệm vụ | Mục tiêu có thưởng. `scope`: `user` · `space`. `kind`: `weekly` · `build` | challenge, boss |
| `Build` | **công trình** | Quest `kind: 'build'` của space: gom đủ Xu và các loại đóng góp để mở một area. Đủ mục thì tự mở, không có bước nhận thưởng | dự án xây dựng chung, project |
| `BuildContribution` | góp công trình | Một lần góp Xu cho công trình, `source`: `self` (ví mình) hoặc `fund` (quỹ xóm, owner/admin) | donate |
| `Garden` / `Tree` | vườn / cây | Mỗi phiên tập trung ≥ 25 phút trồng một cây trong vườn của space | |
| `Mascot` | linh vật | SpaceItem có `function: 'mascot'` (mặc định là mèo), tâm trạng theo độ đông của space | pet, cat (trong code) |
| `Guestbook` | sổ lưu bút | Lời nhắn khách để lại ở space công khai | |
| `Recap` | tóm tắt | Bài đăng tự sinh sau một tụ họp, sự kiện hoặc phiên tập trung dài; người dùng sửa rồi mới đăng | session summary |
| `Wrapped` | Xóm Wrapped | Tổng kết cuối kỳ của user và space | |

Đã bỏ hẳn, không dùng lại: Boss (mùa thi), Đoàn tàu, Bức tường pixel, Pomodoro làm đơn vị tính thưởng, chat "người ở gần".

## 6. Cộng tác, tài liệu, giao tiếp

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| `CollabDoc` | — | Một tài liệu Yjs, `kind`: `board` hoặc `note`. Tên: `space/{spaceId}/{kind}/{collabDocId}` | document, doc (trơn) |
| `Board` | bảng trắng | CollabDoc `kind: 'board'`, vẽ bằng tldraw, gắn với một SpaceItem `whiteboard` | canvas, whiteboard doc |
| `Note` | ghi chú | CollabDoc `kind: 'note'`, soạn bằng Tiptap | document |
| `File` | **tài liệu** | Tệp người dùng tải lên (PDF, ảnh, Office…), lưu ở R2 | document, attachment (khi nói về bản ghi) |
| `Cabinet` | **tủ tài liệu** | SpaceItem `function: 'cabinet'`, có sẵn ở sảnh, chứa file chung của space (`files.zone_id IS NULL`) | drive, library |
| `Shelf` | **kệ tài liệu** | SpaceItem `function: 'shelf'`, mua và nâng cấp được, chứa file riêng của một zone | |
| `ChatChannel` | kênh | `space` (cả xóm), `zone` (phòng), `dm` (tin riêng) | proximity chat, nearby |
| `ChatMessage` | tin nhắn | Một tin trong một kênh | message (trơn), chat (cho một tin) |
| `Post` | bài đăng | Bài trên bảng tin; `kind`: `text` hoặc `recap` | status, story |
| `PostAudience` | người xem | Ai đọc được một bài: `members` (thành viên xóm) · `public` · `followers` · `friends` (`02-domain.md` §5.1) | visibility (dành cho xóm), privacy |
| `Comment` | bình luận | Bình luận dưới post, meetup hoặc file | reply |
| `Reaction` | cảm xúc | Biểu tượng thả vào post hoặc comment | like, emote |
| `Follow` | theo dõi | Theo dõi một user hoặc một space | subscribe |
| `Feed` | bảng tin | Danh sách post từ những gì mình theo dõi | timeline, newsfeed |
| `Notification` | thông báo | Một thông báo cho một user | alert, notify (cho bản ghi) |
| `PushSubscription` | — | Đăng ký Web Push của một trình duyệt | |
| `Report` | báo cáo | Báo cáo vi phạm một user, tin nhắn, bài đăng, file… `ReportState`: `open` · `resolved` · `dismissed` | flag, complaint |
| `SpaceBan` | cấm khỏi xóm | User bị Owner/Admin cấm khỏi một space; không vào lại bằng lời mời | kick (đó là mời ra, vào lại được) |

### Thành phần giao diện (chi tiết: `10-ui.md`, `11-screens.md`)

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| `Hud` | — | Lớp giao diện nổi trên bản đồ khi ở trong xóm | overlay (trơn) |
| `Dock` | thanh điều khiển | Thanh nút dưới đáy: mic, camera, chia sẻ, biểu cảm, tập trung, chat, người, tủ, lịch, cửa hàng | toolbar, control bar |
| `Minimap` | bản đồ nhỏ | Bản đồ thu nhỏ ở góc | |
| `Overview` | xem toàn cảnh | Mức zoom xa nhất, avatar thành chấm | world map |
| `EditMode` | chế độ chỉnh đồ vật | Chế độ đặt, xoay, cất đồ vật (quyền `item.place`) | build mode (dễ lẫn với công trình) |
| `GoTo` | đi tới | Nút đưa avatar tự đi tới một zone hoặc người | teleport (trơn) |
| `Minutes` | biên bản | Ghi chú sinh sau buổi họp | |

## 7. Realtime, media, hạ tầng

| Code | UI | Định nghĩa | Không dùng |
|---|---|---|---|
| `Message` | — | Một đơn vị gửi qua WebSocket, có trường `type` | event, packet |
| `Tick` | — | Một nhịp mô phỏng của world (15 lần/giây) | frame |
| `Snapshot` | — | Toàn bộ trạng thái space gửi một lần khi vào | full state |
| `Delta` | — | Phần thay đổi gửi mỗi tick (`avatars:delta`) | update (trơn), state:delta |
| `Connection` | — | Một kết nối WebSocket của một tab | socket session |
| `ConnectionToken` | — | Token ngắn hạn api cấp để mở WebSocket tới world | ws ticket |
| `shortId` | — | Số nguyên nhỏ world gán cho mỗi avatar trong một space để `avatars:delta` gọn | index, slot |
| `clientMsgId` | — | Mã client sinh cho message cần ack; server trả `message:acked` hoặc `message:rejected` | requestId (cho WS) |
| Khoá Redis | — | `zonelock:{zoneId}`, `knock:{zoneId}:{userId}`, `zonepass:{zoneId}:{userId}`, `cap:{userId}:{yyyymmdd}:{reason}`, `pubsub:user:{userId}`, `pubsub:space:{spaceId}`. Danh sách đầy đủ: `06-data.md` §5 | |
| `world` (app) | — | App `apps/world`: server giữ và mô phỏng thế giới sống của từng xóm qua WebSocket. Phía trình duyệt vẽ nó là `packages/world-view` (Phaser) | gateway (dễ nhầm với API gateway), game server |
| `SpaceSim` | — | Bộ mô phỏng thuần trong `packages/core` cho một space: vị trí, va chạm, zone | RoomSim, world sim |
| `DoorGate` | — | Hàm trong `packages/core/src/sim` hỏi "cửa này có được mở cho người này không"; `syncDoors` hỏi lần lượt các cổng đã đăng ký, cổng đầu tiên từ chối thì cửa giữ đóng. Có ba cổng sẵn: area, khoá phòng, quyền vào zone | door rule, door check |
| `DoorGateVerdict` | — | Kết quả của một `DoorGate`: `{ open: true }` hoặc `{ open: false, reason }` | door result |
| `areaKey`, `zoneKey` (của `MapDoor`) | — | Ràng buộc của cửa trong dữ liệu bản đồ: `areaKey` là khoá area có cổng đặt cửa (hoặc `null`), `zoneKey` là `mapKey` của zone mà cửa dẫn vào (hoặc `null`). Công cụ sinh dữ liệu suy ra một lần từ file xuất; mã chạy không đoán lại từ hình học | door link, door zone id |
| `MediaRoom` | — | Một phòng LiveKit. Tên: `space-{spaceId}` (proximity) và `zone-{zoneId}` | room (trơn) |
| `MediaToken` | — | Token LiveKit do server ký cho một user vào một media room | ticket (trơn) |
| `Track` | — | Một luồng âm thanh, video hoặc chia sẻ màn hình | stream (trơn) |
| `AccessToken` / `RefreshToken` | — | JWT 15 phút / token làm mới trong cookie httpOnly | session |
| `BusEvent` | — | Event nội bộ giữa service qua `EventBus` (Redis Streams) | message, job |
| `Job` | — | Việc nền qua `JobQueue` (nhắc lịch, dọn file…) | task |
| `Port` / `Adapter` | — | Giao diện trong `packages/core/ports` và bản cài đặt ở `packages/adapters` | provider (trơn), driver |

## 8. Danh mục thực thể

Bảng là tên chính thức; chi tiết cột nằm ở `packages/db`, chi tiết nghiệp vụ ở `spec/02-domain.md`.

| Nhóm | Bảng (Postgres) | Ghi chú |
|---|---|---|
| Danh tính | `users`, `user_settings`, `auth_identities`, `refresh_tokens`, `login_tokens`, `connection_tokens` | Hồ sơ nằm luôn trong `users` (handle, display_name, photo_key, bio, look) |
| Mạng xã hội | `follows`, `posts`, `comments`, `reactions`, `notifications` | `follows.target_kind`: `user` · `space` |
| Space | `spaces`, `space_members` (kèm cột `settings` jsonb),  `space_invites`, `space_areas`, `zones`, `zone_access` | `zones` lưu cài đặt của zone theo từng space (zone vẽ ở template) |
| Đồ vật | `items`, `space_items`, `user_items` | `items` là catalog, seed từ repo |
| Kinh tế | `wallets`, `ledger_entries`, `votes`, `vote_ballots` | |
| Hoạt động | `focus_sessions`, `zone_visits`, `gatherings`, `gathering_members`, `thanks`, `streaks`, `quests`, `quest_progress`, `quest_participants`, `trees`, `guestbook_entries` | |
| Lịch | `meetups`, `meetup_rsvps`, `meetup_attendance` | |
| Cộng tác | `collab_docs`, `files`, `file_opens`, `chat_messages` | |
| Kiểm duyệt, thông báo đẩy | `reports`, `space_bans`, `push_subscriptions` | `reports` đa hình theo `target_kind` |

Redis: `presence:{spaceId}`, `feed:{userId}`, `cap:{userId}:{yyyymmdd}:{reason}`, `ratelimit:*`, `rhythm:{zoneId}`, stream `bus:activity` (và `bus:activity:dead` cho event giao lỗi 5 lần).

## 9. Tên cũ → tên mới

Gặp tên cũ trong tài liệu hay code thì đổi theo bảng này.

| Cũ (PRD v1, docs v2) | Mới |
|---|---|
| `player:move`, `player:status` | `avatar:move`, `presence:set` |
| `state:delta` | `avatars:delta` |
| `zone:enter` / `zone:granted` | giữ `zone:entered` (server báo) + `media:granted` (kèm token) |
| `room:item_placed` / `item_moved` | `item:placed` / `item:moved` |
| `map:chunk_unlocked`, `chunk:*`, `space_chunks` | `area:unlocked`, `area:*`, `space_areas` |
| `pomodoro:start`, `heartbeat` (đo input) | `focus:start`, `focus:stop`, `focus:check` (bỏ đo input) |
| `study_sessions` | `zone_visits` + `gatherings` + `focus_sessions` |
| `documents` (PRD v1) | `collab_docs` |
| `map_objects` | `space_items` với `builtin: true` |
| `events`, `rsvps` (PRD v1), "Hẹn phiên" | `meetups`, `meetup_rsvps` |
| `garden_trees` | `trees` |
| `space_files` | `files` |
| Quỹ phòng, cấp phòng | Quỹ xóm, cấp xóm |
| Dự án xây dựng chung | Công trình (`Build`) |
| Phiên học nhóm, học nhóm | Tụ họp (`Gathering`) |
| Chuỗi học | Chuỗi |
| Phòng chờ (trước khi vào) | Kiểm tra thiết bị (`Prejoin`) |
| `RoomSim`, `core/room`, `core/pomodoro` | `SpaceSim`, `core/sim`, `core/focus` |
| Vườn tập trung | Vườn |
| Boss mùa thi, Đoàn tàu học, Bức tường pixel | Bỏ |
