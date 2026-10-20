# 03 · Kiến trúc

> Tên theo `00-glossary.md`. Lý do và so sánh chi tiết: `docs/kien-truc.html`, `docs/index.html` (tab Tech stack, Hạ tầng).

## 1. Tổng thể

```
Trình duyệt (apps/web: Next.js + packages/world-view: Phaser 4)
  │ HTTPS REST        │ WSS (MessagePack)     │ WSS (Yjs)        │ WebRTC
  ▼                   ▼                       ▼                  ▼
apps/api (NestJS)   apps/world (Bun.serve)  apps/collab       LiveKit Cloud
  │                   │                       (Hocuspocus)         │ webhook
  ├── PostgreSQL ◄────┼───────────────────────┤                    ▼
  ├── Redis ◄─────────┤  presence, khoá phòng, nhịp chung     apps/api
  ├── R2 (ký URL)     │
  └── EventBus (Redis Streams `bus:activity`) ◄── world, api, collab
                         ▼
                    apps/worker: thưởng, tụ họp, chuỗi, nhắc lịch, thông báo
```

Web chạy trên Cloudflare Workers. api, world, collab, worker, Postgres, Redis chạy trên Railway (Singapore, private network). WebRTC đi thẳng từ trình duyệt tới LiveKit Cloud.

## 2. Các app

| App | Việc | Không làm |
|---|---|---|
| `apps/web` | Trang, giao diện, ráp `MediaClient`, chạy `packages/world-view` | Không tính quyền, không tính thưởng |
| `apps/api` | REST: tài khoản, mạng xã hội, space, zone, đồ vật, mua bán, file, lịch, ký `MediaToken`, webhook LiveKit | Không giữ trạng thái trong bộ nhớ (chạy nhiều bản sao được) |
| `apps/world` | WebSocket: `SpaceSim` mỗi space (vị trí, va chạm, zone), tick 15 Hz, presence, chat, khoá phòng/xin vào, phiên tập trung, nhịp chung; phát `BusEvent` | Không ký token LiveKit (hỏi api hoặc dùng hàm chung trong services), không cộng Xu |
| `apps/collab` | Hocuspocus: đồng bộ và lưu `collab_docs`; phát `collab.contributed` | Không xử lý quyền ngoài kiểm tra token khi kết nối |
| `apps/worker` | Đọc EventBus (consumer group): ghi thưởng, phát hiện tụ họp, chuỗi, nhiệm vụ, vườn, điểm danh sự kiện, thông báo; job nhắc lịch, dọn file xoá mềm | Không nhận request từ người dùng |

Một space chỉ do **một** tiến trình world mô phỏng tại một thời điểm (định tuyến theo `spaceId`). Giai đoạn đầu chỉ chạy một bản world.

## 3. Các package và luật import

| Package | Chứa | Được import |
|---|---|---|
| `packages/core` | Luật thuần: `rules` (luật theo miền, mỗi miền một file: `zone`, `focus`, `economy`, `permissions`…; hằng số + hàm thuần, xem `02-domain.md`), `sim` (mô phỏng di chuyển, va chạm, zone, tầm gần), `catalog`, `ports` | Không gì cả, trừ hằng enum từ `@xom/protocol/enums` (`import type` hoặc hằng thuần) |
| `packages/protocol` | Schema zod message realtime, `BusEvent`, DTO REST, codec MessagePack, generator `contracts/` | `zod`, `@msgpack/msgpack` |
| `packages/services` | Use case: `enterZone`, `purchaseItem`, `grantReward`, `startFocus`, `uploadFile`… nhận port và `db` qua tham số | `core`, `protocol`, `db` |
| `packages/db` | Drizzle schema, migration, truy vấn | `drizzle-orm`, `protocol/enums` |
| `packages/adapters` | Cài đặt port bằng SDK thật và bản giả | `core` (interface), SDK |
| `packages/world-view` | Phaser 4: vẽ trạng thái, gửi ý định | `core`, `protocol`, `phaser` |
| `packages/ui` | Token và component React | React |
| `apps/*` | Ráp mọi thứ; gọi factory của `packages/adapters` để chọn adapter theo env | Tất cả, trừ app khác |

Biome `noRestrictedImports` chặn: SDK, `drizzle-orm`, `@nestjs/*`, `hono`, `bun`, `node:*` trong `packages/core`; SDK, `@nestjs/*`, `@xom/adapters` trong `packages/services`.

## 4. Port và adapter

| Port | Adapter thật | Bản giả (local, test) |
|---|---|---|
| `MediaProvider` | LiveKit Cloud | token giả |
| `MediaClient` (trình duyệt) | livekit-client | ô màu có tên |
| `Recorder` | LiveKit Egress → R2 | file rỗng |
| `ObjectStore` | R2 (S3 API) | thư mục đĩa, bộ nhớ |
| `HumanCheck` | Turnstile | luôn qua |
| `IdentityProvider` | Google OAuth, email magic link | chọn user có sẵn |
| `Mailer` | dịch vụ email qua **HTTPS API** (đề xuất Resend). Không dùng SMTP: Railway chặn SMTP ra ngoài ở gói Free/Trial/Hobby, chỉ mở từ gói Pro | in link ra console |
| `Notifier` | Web Push (VAPID) | mảng trong bộ nhớ |
| `EventBus` | Redis Streams | bộ nhớ |
| `JobQueue` | BullMQ | chạy ngay |
| `LlmProvider` (tuỳ chọn) | AI Gateway | câu cố định |
| `Clock` | đồng hồ hệ thống | đồng hồ tua được |
| `FileScanner` (sau beta) | ClamAV | luôn sạch |

Mỗi port có một bộ contract test chạy cho mọi adapter của nó (`packages/adapters/test/*-contract.ts`). Thiếu biến môi trường của adapter thật thì app dừng ngay khi khởi động, không âm thầm quay về bản giả.

Trong `apps/api`, `AppModule` lắp port bằng DI token: `{ provide: MEDIA, useFactory: createMedia }`, controller nhận qua `@Inject(MEDIA)` rồi gọi use case trong `packages/services`. World và worker gọi cùng use case đó, không qua Nest.

## 5. Ai ghi bảng nào

Mỗi bảng chỉ một app ghi; app khác đọc hoặc gửi `BusEvent`. Chi tiết cột: `06-data.md`.

| App | Ghi |
|---|---|
| api | `users`, `user_settings`, `auth_identities`, `refresh_tokens`, `login_tokens`, `connection_tokens`, `follows`, `posts`, `comments`, `reactions`, `spaces`, `space_members`, `space_invites`, `space_bans`, `zones`, `zone_access`, `items` (seed), `space_items`, `user_items`, `votes`, `vote_ballots`, `files`, `file_opens`, `meetups`, `meetup_rsvps`, `guestbook_entries`, `reports`, `push_subscriptions` |
| world | `zone_visits`, `chat_messages`, `focus_sessions`, `thanks` |
| collab | `collab_docs` |
| worker | `gatherings`, `gathering_members`, `streaks`, `quests`, `quest_progress`, `space_areas`, `trees`, `meetup_attendance`, `notifications` |
| api **và** worker | `wallets`, `ledger_entries`: ngoại lệ duy nhất. api trừ khi mua, worker cộng khi thưởng; cả hai chỉ đi qua hàm trong `packages/services/economy` (khoá dòng ví bằng `SELECT … FOR UPDATE`, `idempotency_key` unique) |

Ngoại lệ cấp cột (chỉ đúng cột đó, không hơn):

| Cột | App ghi thêm | Lý do |
|---|---|---|
| `notifications.read_at` | api (đánh dấu đã đọc, xoá theo yêu cầu người dùng) | worker tạo thông báo, người dùng đọc qua REST |
| `space_items.state` | world (`item:set_state`: bật radio, lật trang máy chiếu…) | trạng thái đổi liên tục, phải đi cùng tick; api vẫn sở hữu mọi cột còn lại |
| `connection_tokens.consumed_at` | world (tiêu `connectionToken` khi mở WebSocket, qua `verifyConnectionToken` trong `packages/services`) | token dùng một lần phải được tiêu nguyên tử đúng lúc nối; api chỉ INSERT |
| `focus_sessions` khi xác nhận qua REST | không có: api phát `focus.confirmed`, world áp vào phiên | giữ đúng một app ghi |

Trạng thái tạm sống ở Redis, do world ghi: presence, khoá phòng (`zonelock:{zoneId}`), xin vào (`knock:{zoneId}:{userId}`), vé qua cửa sau khi được chấp nhận (`zonepass:{zoneId}:{userId}`), nhịp chung.

## 6. Luồng chính

**Vào một zone**
1. Client gửi `avatar:move`. World (`SpaceSim`) thấy avatar bước qua ranh giới zone.
2. Zone `private` mà user không có trong `zone_access`, hoặc zone đang khoá: world coi ranh giới là tường, gửi `zone:blocked` kèm lý do (client hiện nút **Xin vào** nếu đang khoá).
3. Được vào: world ghi `zone_visits`, phát `zone.entered`, gửi `zone:entered` kèm trạng thái nhịp chung và tóm tắt kệ, rồi gửi riêng `chat:history` của kênh zone; ký `MediaToken` cho `zone-{zoneId}` (dùng chung hàm của `packages/services` với api) và gửi `media:granted`.

**Khoá phòng và xin vào**
1. Người trong zone gửi `zone:lock`. World ghi Redis, phát `zone:locked` cho cả space (để bản đồ hiện ổ khoá).
2. Người ngoài gửi `zone:knock`. World gửi `zone:knocked` cho mọi người trong zone; ai đó trả lời `zone:answer`. Hết 60 giây không ai trả lời thì kết thúc `expired`.
3. Được chấp nhận: người xin vào nhận quyền đi qua ranh giới cho tới khi rời zone. Người cuối cùng rời zone thì khoá tự mở (`zone:unlocked`).

**Mở khu mới**: worker thấy công trình (`quests` kiểu build) đủ mọi mục → ghi `space_areas`, phát `area.unlocked` → world nạp lại va chạm và gửi `area:unlocked` cho cả space.

**Thưởng Xu**
1. World/api/collab phát `BusEvent` thô (`focus.ended`, `zone.left`, `thanks.sent`, `file.opened`, `collab.contributed`, `meetup.ended`…), không tính Xu.
2. Worker áp luật trong `packages/core/rules` (trần ngày qua Redis `cap:*`), gọi `grantReward` (ledger + ví user + 20% vào quỹ, một transaction, `idempotencyKey` suy ra từ event).
3. Worker gửi `wallet:changed` cho user qua world (world đọc stream thông báo hoặc pub/sub Redis).

**Mua đồ bằng quỹ xóm**
1. Client gọi `POST /v1/spaces/:spaceId/purchases` kèm `Idempotency-Key`. Món trên ngưỡng thì tạo `vote` thay vì mua ngay.
2. api gọi `purchaseItem`: khoá ví quỹ, ghi ledger, trừ số dư, tạo `space_items`, commit.
3. api phát `item.purchased`; world gửi `item:placed` cho cả space.

**Tải file lên kệ hoặc tủ**
1. `POST /v1/spaces/:spaceId/files` → api kiểm tra quyền, dung lượng, loại → trả URL PUT ký sẵn (5 phút).
2. Trình duyệt PUT thẳng lên R2. Gọi `POST /v1/files/:fileId/complete` → api kiểm tra kích thước thật, ghi `files`, phát `file.added` → world gửi `files:changed`.

**Nhắc sự kiện**: api tạo `meetups` thì đặt job nhắc (JobQueue) 10 phút trước giờ bắt đầu; worker gửi thông báo và `meetup:starting` (client hiện nút "Đi tới").

## 7. Môi trường

| | local | staging | production |
|---|---|---|---|
| Adapter | bản giả hết, không cần mạng | thật (LiveKit, R2 bucket staging) | thật |
| Dữ liệu | Postgres + Redis local, seed mẫu | Railway | Railway, sao lưu hằng ngày, giữ 7 bản |
| Deploy | `bun run dev` | tự động khi merge nhánh chính | khi gắn tag release |

## 8. Ngôn ngữ khác

Service viết bằng Go/Python/Rust tham gia bằng `contracts/` (OpenAPI, AsyncAPI, JSON Schema sinh từ `packages/protocol`), đọc `BusEvent` từ Redis Streams, xác thực bằng JWT EdDSA với public key ở `/.well-known/jwks.json`. Phải qua bộ contract test trong `tools/contract-test`.

## 9. Mở rộng

- Giai đoạn 1 (tới ~100–150 người/space): một topic mỗi space, mỗi tick một message gộp.
- Giai đoạn 2 (> 150–200 người/space hoặc k6 đo vượt ngân sách): world ghép message theo từng connection với LOD theo `camera:view`.
- World nghẽn CPU: thay bằng bản Go theo cùng giao thức, chạy chung bộ contract test.
