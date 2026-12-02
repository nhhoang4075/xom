# 04 · Giao thức realtime (WebSocket)

> Nguồn sự thật là code: `packages/protocol/src/realtime/*` (schema zod), `packages/protocol/src/codec.ts`, `packages/protocol/src/bus/index.ts`.
> Bản máy đọc cho ngôn ngữ khác: `contracts/asyncapi.yaml` và `contracts/schemas/<Tên>Message.json` (sinh bằng `bun run contracts`).
> Tên theo `00-glossary.md`. Số có "(đề xuất)" là mặc định, cân bằng lại sau khi đo bằng k6.

## 1. Tổng quan

| Mục | Quy ước |
|---|---|
| Kết nối | `wss://world.xom.app/ws?token=<connectionToken>`; một connection = một tab = một space |
| Khung | Chỉ frame **binary**; mỗi frame đúng một message MessagePack. Frame text → đóng với mã 1003 |
| Phân biệt | Trường `type` dạng `entity:verb` (discriminated union `ClientMessage` / `ServerMessage`) |
| Tên | C→S: động từ mệnh lệnh (`chat:send`). S→C: quá khứ hoặc danh từ trạng thái (`chat:message`, `zone:entered`). Có test kiểm tra |
| Toạ độ | `x, y` pixel thế giới (số nguyên), `tx, ty` toạ độ ô; 1 ô = 32 px |
| Thời gian | `t` = epoch ms theo giờ server. Client ước lượng lệch giờ bằng `connection:ping`/`pong` |
| ID | UUIDv7 dạng chuỗi; riêng `avatars:delta` dùng `shortId` (0–65535) cho gọn |
| Kích thước | Frame client ≤ 4 KB (`MAX_CLIENT_FRAME_BYTES`, đề xuất). Server không giới hạn cứng nhưng snapshot nên < 64 KB với 50 người |
| Phiên bản | `PROTOCOL_VERSION = 3` (§14) |
| Server quyết định | Client chỉ gửi ý định. Vị trí, zone, quyền, Xu đều do server tính |

Codec dùng chung (`@xom/protocol/codec`):

| Hàm | Ai dùng | Việc |
|---|---|---|
| `decodeClientMessage(bytes)` | world | kiểm tra cỡ → MessagePack → zod. Trả `{ok, message}` hoặc `{ok:false, reason, type?}` |
| `encodeServerMessage(msg, {validate})` | world | validate rồi mã hoá; `validate:false` cho `avatars:delta` ở đường nóng |
| `decodeServerMessage`, `encodeClientMessage` | web, world-view | chiều ngược lại |

## 2. Vòng đời connection

```
Web                          api                         world
 │ POST /v1/connection-tokens  │                             │
 │────────────────────────────►│ ký token 1 lần, 30 giây     │
 │◄────────────────────────────│ {connectionToken, worldUrl}│
 │ WS upgrade ?token=…         │                             │
 │──────────────────────────────────────────────────────────►│ kiểm tra token TRƯỚC khi upgrade (401 nếu sai)
 │ space:join {spaceId, protocolVersion}                     │
 │──────────────────────────────────────────────────────────►│ kiểm tra version, quyền, vị trí cũ
 │◄──────────────────────────────────────────────────────────│ space:snapshot
 │◄──────────────────────────────────────────────────────────│ media:granted (space-{spaceId})
 │◄──────────────────────────────────────────────────────────│ avatars:delta mỗi tick …
```

| Bước | Quy tắc |
|---|---|
| Xác thực | Trình duyệt không đặt được header `Authorization` cho WebSocket, nên api cấp `connectionToken` (dùng một lần, sống 30 giây, gắn `userId` + `spaceId`, đề xuất). World kiểm tra trong `fetch` trước `server.upgrade`; sai thì trả 401, không mở WebSocket |
| `space:join` | Phải là message đầu tiên, trong 10 giây (đề xuất). `spaceId` phải khớp token. Message khác trước khi join → `message:rejected {code: not_joined}` |
| Sai phiên bản | `protocolVersion` khác server → `message:rejected {code: protocol_mismatch}` + `connection:closing {reason: protocol_mismatch, retryable: false}`; web hiện "Có bản mới, tải lại trang" |
| Snapshot | Gửi khi join, khi nối lại, khi dịch chuyển xa ("Đi tới" một người ở xa). Client xoá hết trạng thái cũ và các input `avatar:move` chưa xác nhận |
| Nhiều tab | Cùng user mở tab thứ hai vào **cùng space**: tab cũ nhận `connection:closing {reason: replaced, retryable: false}`. Khác space thì giữ cả hai (đề xuất) |
| Ping | Client gửi `connection:ping {clientT}` mỗi 1 giây (đồng bộ đồng hồ, §3); `clientT` là giờ đơn điệu của client (`performance.now()`), server chỉ lặp lại. Server đáp `connection:pong` (trường ở §3 "Đồng bộ đồng hồ"). Không nhận message nào trong 45 giây → server đóng (`idle_timeout`). Bun `sendPings` vẫn bật ở tầng frame |
| Ân hạn | Mất kết nối không chủ động: world giữ avatar (đứng yên, presence `away`), zone, phiên tập trung, lượt xin vào trong **30 giây** (đề xuất). Nối lại kịp → snapshot có `self.resumed = true` |
| Rời chủ động | `space:leave` (hoặc đóng tab có `beforeunload`) → bỏ ân hạn, `avatar:left` ngay |
| Nối lại | Exponential backoff + full jitter: chờ ngẫu nhiên 0..min(30 s, 500 ms × 2^n). Mỗi lần nối lại xin `connectionToken` mới, gửi `space:join`, nhận snapshot mới. Không có "resume delta": snapshot luôn đầy đủ |
| Server đóng | Luôn gửi `connection:closing {reason, retryable, retryAfterMs?}` trước frame close (ngoại lệ: frame > 16 KB bị runtime đóng ngay với mã 1009 để bảo vệ bộ nhớ; frame 4–16 KB vẫn nhận `message:rejected {code: payload_too_large}`). `retryable: false` thì client không tự nối lại |

`connection:closing.reason` (`CLOSE_REASONS`): `normal`, `protocol_mismatch`, `unauthenticated`, `replaced`, `removed` (bị mời ra), `banned`, `space_deleted`, `server_restart` (nối lại sau `retryAfterMs`), `idle_timeout`, `rate_limited`.

## 3. Tick, di chuyển và delta

| Mục | Giá trị |
|---|---|
| Tick | 15 Hz, `TICK_MS` = 1000 / 15 ≈ 66,667 ms. Mỗi tick có số thứ tự `tick` tăng đúng 1. Mỗi tick server bước **đúng một bước** cho mỗi avatar |
| Lập lịch tick | Bù trôi: tick thứ n chạy lúc `giờ_bắt_đầu + n × TICK_MS` (tính từ giờ bắt đầu, không từ lúc tick trước chạy thật), hẹn bằng `max(0, giờ_đến_hạn − bây_giờ)`. Trễ quá 5 tick thì đặt lại giờ bắt đầu, không chạy dồn |
| `avatar:move` | `{tick, dx, dy, dir?}` với `dx, dy ∈ {-1, 0, 1}`; `tick` là tick server mà input nhắm tới. Client gửi mỗi tick khi đang đi, ngay tick đổi hướng hoặc dừng, và thêm 2 tick sau khi dừng; **tối đa 20/giây**. Không bao giờ gửi toạ độ |
| Bộ đệm input | Server giữ input của mỗi avatar theo `tick`. Tới tick T: có input nhãn T thì áp (cùng nhãn thì lấy cái đến sau), không có thì giữ ý định cũ; rồi bước một lần. Input đến khi nhãn ≤ tick đã xử lý bị bỏ và `late` += 1; nhãn > tick hiện tại + 16 bị bỏ (không tính `late`) |
| Hạn ý định | `INTENT_TTL_TICKS` = 4 (≈ 267 ms): ý định có nhãn u còn hiệu lực ở tick T khi `T − u ≤ 4`; quá hạn avatar dừng (rớt mạng thì tự dừng) |
| Tốc độ | Hằng số server, 5 ô/giây = 160 px/giây (đề xuất; chéo chuẩn hoá), tức mỗi tick 160 / 15 px. Va chạm, ranh giới zone khoá/private, area khoá đều do `SpaceSim` (`packages/core/sim`) tính |
| Đồng bộ đồng hồ | Mỗi pong cho một lần đo `độ_lệch_đo = t + RTT/2 − giờ_client_lúc_nhận`, với `RTT = giờ_client_lúc_nhận − clientT`. Client lấy lần đo có RTT nhỏ nhất trong 4 pong gần nhất; `độ_lệch += (độ_lệch_đo − độ_lệch) × 0,3` (lần đầu gán luôn). `giờ_server_ước_lượng = giờ_client + độ_lệch`. `connection:pong` gồm `{clientT, t, tick, late, slackMs?}`: `tick` là tick server vừa xử lý xong, `late` là số input của connection bị bỏ vì trễ từ lúc join, `slackMs` là nhỏ nhất kể từ pong trước của `giờ_dự_định_chạy_tick_nhãn − giờ_input_đến` trên các input đã áp (bỏ trống nếu không có input) |
| Mốc tick | `giờ_tick(k) = tickPhase + k × TICK_MS`, với `tickPhase` là trung bình trượt (hệ số 0,3) của `t − tick × TICK_MS` lấy từ `space:snapshot`, `avatars:delta` và `connection:pong` |
| Chạy trước (`lead`) | Client chạy tick k khi `giờ_server_ước_lượng ≥ giờ_tick(k) − lead × TICK_MS`, mỗi lần kiểm tra chạy tối đa 5 tick (lệch hơn thì đặt lại). `lead` bắt đầu 3, trong khoảng 1–12: +1 khi `late` trong pong tăng; −1 khi 10 pong gần nhất đều có `slackMs` > 3 × `TICK_MS`; xoá cửa sổ đo sau mỗi lần đổi. Client chưa gửi `avatar:move` khi chưa có lần đo độ lệch đầu tiên |
| Dự đoán | Client chạy cùng hàm bước của `SpaceSim` cho avatar của mình, mỗi tick một bước, và nhớ input đã gửi theo `tick`. Nhận `avatars:delta` có avatar của mình: bỏ lịch sử có `tick ≤ tick của delta`, đặt lại vị trí server, chạy lại các tick còn lại. Sai số < 32 px thì trượt dần về vị trí mới (hằng số thời gian 100 ms), ≥ 32 px thì nhảy thẳng |
| Nội suy | Avatar người khác vẽ trễ ~100 ms, trượt giữa hai bản tin |

### `avatars:delta` (định dạng gộp)

```ts
{ type: "avatars:delta", tick, t,
  avatars: [[shortId, x, y, state], …],          // chỉ avatar thay đổi trong tick
  farAvatars?: [[shortId, qx, qy, state], …] }   // chỉ giai đoạn 2
```

| Trường | Ý nghĩa |
|---|---|
| `shortId` | Số ngắn gán khi avatar vào space (có trong `Avatar.shortId` của snapshot / `avatar:joined`). Chỉ tái dùng sau `avatar:left` |
| `x, y` | Pixel, số nguyên |
| `state` | bit 0–1 = chỉ số hướng theo `DIRS` (`down`=0, `left`=1, `right`=2, `up`=3); bit 2 = đang đi. Bit 3 dành sẵn |
| `qx, qy` | Toạ độ làm tròn 1/4 ô: `qx = round(x / 8)` |

Avatar dừng lại xuất hiện một lần với bit "đang đi" = 0, rồi không gửi nữa. Với 50 người, một delta đầy đủ < 600 byte (có test).

### Giai đoạn 1 và giai đoạn 2 (LOD)

| | Giai đoạn 1 (mặc định, tới ~100–150 người/space) | Giai đoạn 2 (> 150–200 người hoặc k6 vượt ngân sách) |
|---|---|---|
| Phát | Một topic `space:{spaceId}`; cuối tick mã hoá **một lần** rồi `server.publish` | Lặp từng connection, ghép message riêng, `ws.send` |
| Nội dung | Mọi avatar thay đổi ở `avatars` | Trong khung `camera:view` (+1 ô lề): `avatars` mỗi tick. Ngoài khung: `farAvatars` mỗi 3 tick (5 Hz), làm tròn 1/4 ô |
| `camera:view` | Client vẫn gửi nhưng server bỏ qua | `{tx, ty, tw, th, zoomLevel}` tối đa 4/giây; gửi khi kéo, zoom, đổi cỡ cửa sổ |
| Client | Không đổi code: luôn xử lý cả `avatars` và `farAvatars` nếu có | |

Âm thanh, video luôn theo vị trí avatar, không theo camera.

## 4. Ack, khử trùng, thứ tự

| Quy tắc | Chi tiết |
|---|---|
| Message cần ack | Có `clientMsgId` (chuỗi 8–64 ký tự, client sinh UUID): `chat:send`, `zone:lock`, `zone:unlock`, `zone:knock`, `zone:answer`, `focus:start`, `focus:stop`, `rhythm:*`, `item:set_state`, `thanks:send` |
| Kết quả | Thành công: `message:acked {clientMsgId, refId?}` (`refId` = ID bản ghi vừa tạo, ví dụ `chatMessageId`). Thất bại: `message:rejected {clientMsgId, refType, code}` |
| Khử trùng | World nhớ `clientMsgId` của mỗi user 5 phút (Redis, đề xuất). Gửi lại cùng id → trả lại đúng ack cũ, không làm lại. Client gửi lại khi chưa có ack sau 5 giây hoặc sau khi nối lại |
| Không ack | `avatar:move` (xác nhận bằng `tick` của `avatars:delta`), `camera:view`, `presence:set`, `emote:send`, `connection:ping`, `zone:cancel_knock`, `focus:confirm`, `media:renew` (kết quả là message khác) |
| Thứ tự | Trong một connection, server xử lý theo thứ tự nhận và gửi theo thứ tự phát. Giữa các connection không đảm bảo thứ tự; dùng `t` và `tick` để so |
| Tin chat của chính mình | Client hiện ngay ở trạng thái "đang gửi", thay bằng bản `chat:message` (có cùng `chatMessageId` = `refId`) khi ack |

## 5. Lỗi

`message:rejected {clientMsgId?, refType, code, detail?, retryAfterMs?}`. `code` thuộc `ERROR_CODES` (chung với REST, xem `05-api.md` §3). Mã hay gặp ở realtime:

| `code` | Khi nào |
|---|---|
| `validation_failed` | Sai schema (world có `type` thì điền `refType`, không thì `unknown`) |
| `payload_too_large` | Frame > 4 KB |
| `rate_limited` | Vượt §6, kèm `retryAfterMs` |
| `not_joined` | Chưa `space:join` |
| `protocol_mismatch` | Sai `PROTOCOL_VERSION` |
| `forbidden` | Không đủ quyền (ví dụ guest bật nhịp chung nếu 02-domain cấm) |
| `not_in_zone` | `zone:lock`, `rhythm:*`, `chat:send` kênh zone khi không đứng trong zone |
| `zone_locked`, `zone_private`, `knock_pending` | Xin vào sai trạng thái |
| `focus_active`, `focus_not_active`, `rhythm_active`, `rhythm_not_active` | Sai trạng thái tập trung / nhịp chung |
| `cap_reached` | Vượt trần ngày (ví dụ cho 5 lượt cảm ơn/ngày) |
| `internal`, `unavailable` | Lỗi server; client có thể thử lại |

Vượt tần suất nặng (gấp 5 lần giới hạn trong 10 giây, đề xuất) → `connection:closing {reason: rate_limited, retryable: true, retryAfterMs: 10000}`.

## 6. Bảng message

Tần suất C→S là giới hạn theo connection (cửa sổ trượt), vượt thì bị bỏ và nhận `message:rejected`. Tần suất S→C là mức tối đa server gửi. Schema: `contracts/schemas/<Tên>Message.json`, tên = PascalCase của `type` + `Message` (ví dụ `zone:cancel_knock` → `ZoneCancelKnockMessage.json`).

### Client → server

| `type` | Trường chính | Tối đa | Ack | Mục |
|---|---|---|---|---|
| `connection:ping` | `clientT` | 1/giây | | §2 |
| `space:join` | `spaceId, protocolVersion, clientVersion?` | 2/10 giây | | §2 |
| `space:leave` | — | 1/giây | | §2 |
| `avatar:move` | `tick, dx, dy, dir?` | 20/giây | tick | §3 |
| `camera:view` | `tx, ty, tw, th, zoomLevel` | 4/giây | | §3 |
| `presence:set` | `state` (`online`/`away`/`busy`) | 1/giây | | §7 |
| `emote:send` | `emoteKey` | 3/3 giây | | §7 |
| `zone:lock` / `zone:unlock` | `clientMsgId` | 2/5 giây | ✓ | §8 |
| `zone:knock` | `clientMsgId, zoneId` | 1/10 giây | ✓ | §8 |
| `zone:cancel_knock` | `zoneId` | 2/giây | | §8 |
| `zone:answer` | `clientMsgId, userId, accept` | 5/giây | ✓ | §8 |
| `media:renew` | `mediaRoom` | 1/10 giây | | §8 |
| `chat:send` | `clientMsgId, channel, text, toUserId?, fileId?` | 5/10 giây | ✓ | §9 |
| `focus:start` | `clientMsgId, rhythm, label?` | 2/5 giây | ✓ | §10 |
| `focus:stop` | `clientMsgId` | 2/5 giây | ✓ | §10 |
| `focus:confirm` | `focusSessionId, checkId` | 1/giây | | §10 |
| `rhythm:start` | `clientMsgId, rhythm` (`25_5`/`50_10`) | 2/5 giây | ✓ | §10 |
| `rhythm:stop` / `rhythm:join` / `rhythm:leave` | `clientMsgId` | 2/5 giây | ✓ | §10 |
| `item:set_state` | `clientMsgId, spaceItemId, state` | 2/giây | ✓ | §11 |
| `thanks:send` | `clientMsgId, toUserId, fileId?` | 5/phút | ✓ | §11 |

### Server → client

| `type` | Trường chính | Gửi cho | Tần suất |
|---|---|---|---|
| `connection:pong` | `clientT, t, tick, late, slackMs?` | người ping | theo ping |
| `connection:closing` | `reason, retryable, retryAfterMs?` | connection bị đóng | |
| `message:acked` | `clientMsgId, refId?, t` | người gửi | |
| `message:rejected` | `clientMsgId?, refType, code, detail?, retryAfterMs?` | người gửi | |
| `space:snapshot` | `spaceId, tick, t, protocolVersion, self, spaceLevel, avatars, zones, areas, spaceItems, activeMeetups, zoneAccess?` | người vừa join | khi join/nối lại/dịch chuyển |
| `avatars:delta` | `tick, t, avatars, farAvatars?` | cả space (GĐ1) / từng connection (GĐ2) | 15/giây |
| `avatar:joined` / `avatar:left` | `avatar` / `userId, shortId` | cả space | |
| `avatar:look_changed` | `userId, look` | cả space | |
| `presence:changed` | `userId, presence` | cả space (theo cài đặt riêng tư) | gộp theo tick |
| `emote:shown` | `userId, emoteKey` | cả space | |
| `zone:entered` | `zoneId, userId, via, context?` | cả space; `context` chỉ trong bản cho người vào | |
| `zone:left` | `zoneId, userId` | cả space | |
| `zone:blocked` | `zoneId, reason, canKnock` | người bị chặn | 1/2 giây mỗi zone |
| `zone:locked` / `zone:unlocked` | `zoneId, byUserId` / `+ reason` | cả space | |
| `zone:access_changed` | `zoneIds, t` | chỉ người có danh sách đổi | khi `zone_access` của người đó đổi |
| `zone:knocked` | `zoneId, userId, displayName, expiresAt` | người trong zone + người xin | |
| `zone:knock_answered` | `zoneId, userId, outcome, byUserId, passUntil` | người trong zone + người xin | |
| `zone:configured` | `zoneId, name, privacy, mode` | cả space | |
| `media:granted` | `mediaRoom, zoneId, url, token, expiresAt, canPublish` | một user | |
| `media:revoked` | `mediaRoom, reason` | một user | |
| `chat:message` | `chatMessage` | theo kênh (§9) | |
| `chat:history` | `channel: zone, zoneId, chatMessages ≤ 50` | người vừa vào zone | |
| `chat:removed` | `chatMessageId, channel` | người đã nhận tin | |
| `focus:started` / `focus:ended` | `focusSession` / `focusSessionId, reason, focusedMinutes…` | mọi tab của user | |
| `focus:check` | `focusSessionId, checkId, deadline` | user | ~1/60 phút |
| `rhythm:state` | `zoneId, zoneRhythm \| null` | người trong zone | khi đổi |
| `item:placed` / `item:moved` / `item:removed` | `spaceItem` / `spaceItemId, tx, ty…` / `spaceItemId` | cả space | |
| `item:state_changed` | `spaceItemId, state, byUserId` | cả space | |
| `area:unlocked` | `areaKey, questId` | cả space | |
| `quest:progressed` | `questId, progress, target, completed` | user hoặc cả space | 1/5 giây mỗi quest |
| `space:level_changed` | `spaceLevel` | cả space | |
| `wallet:changed` | `owner, ownerId, currency, balance, delta, reason, ledgerEntryId` | user (ví cá nhân) / cả space (quỹ) | |
| `files:changed` | `zoneId, fileId, change` | tủ: cả space; kệ: người vào được zone | |
| `meetup:starting` | `meetup` | người trả lời yes/maybe đang online | 1 lần, 10 phút trước |
| `meetup:started` / `meetup:ended` | `meetup` / `meetupId, zoneId` | cả space | |
| `thanks:given` | `thanksId, fromUserId, toUserId, fileId` | hai người + người cùng zone | |
| `notification:created` | `notification, unreadCount` | mọi tab của user | |

## 7. Presence và emote

| Quy tắc | Chi tiết |
|---|---|
| `presence:set` | Client gửi `busy` (tự đặt), `away` (không thấy thao tác > 10 phút; chỉ dùng cho hiển thị, **không** dùng để chấm thưởng), `online` (quay lại). `offline` do server đặt |
| `activity` | Server tự đặt: `focusing` khi có phiên tập trung (trừ khi `UserSettings.privacy.showFocusing = false`), `in_meetup`, `sharing_screen` |
| Riêng tư | `privacy.presenceVisibleTo = nobody` thì người khác thấy `offline` nhưng avatar vẫn đi trên bản đồ (đề xuất; xem điểm mở) |
| Emote | `emote:send {emoteKey}` → `emote:shown` cho cả space; hiện 3 giây trên đầu avatar (đề xuất). Danh sách `emoteKey` do 13-avatar quy định |

## 8. Zone, khoá phòng, xin vào, media

### Vào/ra zone

1. Client chỉ gửi `avatar:move`. `SpaceSim` thấy avatar bước qua ranh giới zone.
2. Không được vào (`private` mà không có trong `zone_access` (hoãn), đang khoá, đang giữ chỗ cho sự kiện riêng): ranh giới thành tường, gửi `zone:blocked {reason, canKnock}`.
3. Được vào: world ghi `zone_visits`, phát BusEvent `zone.entered`, rồi gửi theo thứ tự:
   - `zone:entered` cho cả space (bản cho chính người vào có `context`: nhịp chung, tóm tắt kệ, sự kiện đang diễn ra, người đang xin vào);
   - `chat:history` (50 tin gần nhất trong 24 giờ) cho người vào;
   - `media:granted` cho `zone-{zoneId}` (`canPublish = false` nếu zone `quiet`, hoặc `stage` mà không ở trên sân khấu).
4. Ra zone: `zone:left` cho cả space, `media:revoked {reason: left_zone}` cho người ra, BusEvent `zone.left`; client quay về media room `space-{spaceId}` (proximity).

`via` (`ZONE_ENTRY_KINDS`): `walk` (đi vào bình thường), `knock` (được chấp nhận), `admin` (Owner/Admin vào thẳng zone đang khoá, người trong phòng thấy thông báo), `meetup_guest` (người được mời của sự kiện đang diễn ra ở zone).

### Khoá phòng và xin vào

| Bước | Message | Quy tắc |
|---|---|---|
| Khoá | `zone:lock` → `zone:locked` (cả space) | Chỉ người đang trong zone `open`. Zone `private` không cần khoá |
| Bị chặn | `zone:blocked {reason: locked, canKnock: true}` | Client hiện nút **Xin vào** |
| Xin vào | `zone:knock {zoneId}` → `zone:knocked` (người trong zone + người xin) | Phải đứng cách ranh giới ≤ 2 ô (đề xuất). Mỗi user một lượt đang chờ cho mỗi zone; sau `declined` chờ 30 giây mới xin lại (đề xuất); tối đa 3 lần xin mỗi 5 phút mỗi zone, quá thì `message:rejected {code: rate_limited, retryAfterMs}` (mỗi lần xin báo cả phòng nên phải chặn làm phiền) |
| Trả lời | `zone:answer {userId, accept}` → `zone:knock_answered` | Bất kỳ ai trong zone; câu trả lời đầu tiên thắng, các câu sau nhận `message:rejected {code: conflict}` |
| Hết hạn | `zone:knock_answered {outcome: expired}` | 60 giây không ai trả lời (đề xuất) |
| Huỷ | `zone:cancel_knock` → `zone:knock_answered {outcome: cancelled}` | Người xin rời đi xa > 4 ô cũng tự huỷ (đề xuất) |
| Được vào | `outcome: accepted, passUntil` | Có "vé đi qua" tới `passUntil` (60 giây, đề xuất) hoặc tới khi rời zone |
| Mở khoá | `zone:unlock` → `zone:unlocked {reason: manual}` | Người cuối cùng rời zone → `zone:unlocked {reason: emptied, byUserId: null}`; các lượt đang chờ → `cancelled` |

Trạng thái khoá và lượt xin vào nằm ở Redis do world ghi; snapshot có `ZoneState.locked` để bản đồ hiện ổ khoá ở mọi mức zoom.

### Đổi tên và cài đặt zone

Chỉ Owner/Admin, qua REST `PATCH /v1/spaces/:spaceId/zones/:zoneId`. **Tên phòng không đổi theo sự kiện.** api phát `zone.configured` → world gửi `zone:configured` cho cả space; nếu `accessChanged` là `true`, world nạp lại `zone_access` của những người đang kết nối trong space đó và gửi `zone:access_changed` cho người nào có danh sách đổi (nạp lại từ DB nên nhận trùng event vẫn an toàn); nếu `mode` đổi sang `quiet`, world gửi `media:granted` mới (`canPublish: false`) cho người trong zone; nếu thành `private`, người không có quyền đang trong zone được để yên tới khi rời (đề xuất).

### Media

| Media room | Khi nào | Token |
|---|---|---|
| `space-{spaceId}` | Ngay sau `space:snapshot` | `media:granted {zoneId: null}`; proximity tự nối < 3 ô, tắt > 3,6 ô, tối đa 12 luồng video nhận |
| `zone-{zoneId}` | Khi vào zone | `media:granted {zoneId}` |

Token hết hạn 1 giờ: client gửi `media:renew {mediaRoom}` khi còn ≤ 5 phút; server trả `media:granted` mới. World ký token bằng hàm chung trong `packages/services` (cùng hàm với REST `POST /v1/spaces/:spaceId/media-tokens`).

## 9. Chat

| Kênh | Client gửi | Ai nhận `chat:message` | Lịch sử |
|---|---|---|---|
| `space` | `{channel: "space", text}` | cả space (trừ người tắt chat space trong `MemberSettings` thì không có thông báo, vẫn thấy tin) | REST `GET /v1/spaces/:spaceId/chat-messages?channel=space` |
| `zone` | `{channel: "zone", text}`, **không gửi `zoneId`** | người đang đứng trong zone theo vị trí server | `chat:history` khi vào; thêm qua REST (zone private: phải có quyền vào) |
| `dm` | `{channel: "dm", toUserId, text}` | hai người, ở mọi tab và mọi space (qua Redis user topic) | REST `GET /v1/me/dm-threads/:userId` |

- World ghi `chat_messages`, phát `chat.sent` (không kèm nội dung), ack bằng `refId = chatMessageId`.
- `toUserId` cấm với kênh khác `dm`. DM bị chặn theo `UserSettings.privacy.dmFrom` → `forbidden`.
- File đính kèm: tải lên trước qua REST với `source: chat` (lưu vào tủ, thư mục "Từ chat"), rồi gửi `fileId`.
- Bong bóng: tin `space`/`zone` hiện 4 giây trên đầu avatar, ẩn ở mức toàn cảnh (client tự làm từ `chat:message`).
- Xoá tin: REST → `chat:removed`.

## 10. Phiên tập trung và nhịp chung

| Bước | Message | Quy tắc |
|---|---|---|
| Bắt đầu | `focus:start {rhythm, label?}` → ack (`refId = focusSessionId`) + `focus:started` | Một phiên mỗi user; phiên ở tab/space khác kết thúc với `replaced`. Phát `focus.started` |
| Hỏi thăm | `focus:check {checkId, deadline}` | ~60 phút một lần. Không đo bàn phím/chuột, không bắt tab phải hiện |
| Trả lời | `focus:confirm {focusSessionId, checkId}` hoặc REST `POST /v1/me/focus-confirmations` (từ thông báo đẩy) | Quá `deadline` (10 phút) → `focus:ended {reason: check_missed}`, tính tới lần trả lời gần nhất |
| Dừng | `focus:stop` → `focus:ended {reason: stopped}` | Phần đã tập trung vẫn tính. Mất kết nối quá ân hạn → `disconnected` |
| Thưởng | — | World phát `focus.ended`; worker tính Xu (1 Xu/5 phút, giảm dần, trần) rồi gửi `wallet:changed` |

Nhịp chung (`ZoneRhythm`, Redis `rhythm:{zoneId}`):

| Bước | Message | Quy tắc |
|---|---|---|
| Bật | `rhythm:start {rhythm: "25_5" \| "50_10"}` | Người trong zone; người bật tự nhập. Zone đã có nhịp → `rhythm_active` |
| Nhập/rời | `rhythm:join` / `rhythm:leave` | Vào giữa chừng thì nhập chu kỳ đang chạy. Ra khỏi zone thì tự rời |
| Tắt | `rhythm:stop` | Ai trong zone cũng tắt được (đề xuất); zone hết người thì tự tắt |
| Trạng thái | `rhythm:state {zoneId, zoneRhythm}` | Gửi cho người trong zone mỗi khi đổi (bật, tắt, nhập, rời, đổi pha). Client tự đếm ngược từ `startedAt`; `phase`, `phaseEndsAt` để hiện nhanh. Giờ nghỉ: client tự mở mic nếu `UserSettings.focus.unmuteOnBreak` |

Nhịp chung và phiên tập trung độc lập: nhập nhịp không tự bắt đầu phiên (web gợi ý bấm cả hai, đề xuất).

## 11. Đồ vật, area, ví, tài liệu, sự kiện, cảm ơn

| Luồng | Message |
|---|---|
| Mua đồ | REST `POST /v1/spaces/:spaceId/purchases` (Idempotency-Key) → api ghi ledger + `space_items`, phát `item.purchased` (+ `wallet.changed`) → world gửi `item:placed` và `wallet:changed` (quỹ) cho cả space |
| Dời/cất đồ | REST → `item.moved` / `item.removed` → `item:moved` / `item:removed`. World cập nhật va chạm của `SpaceSim` |
| Radio, máy chiếu | `item:set_state {spaceItemId, state}` → `item:state_changed`. Radio: `startedAt` để mọi client phát đồng bộ; máy chiếu: `fileId`, `page`. Trạng thái tạm ở Redis do world giữ |
| Nâng cấp kệ | REST → `item.upgraded` → `item:state_changed {state.function: shelf, level}` |
| Mở area | Góp Xu qua REST `POST /v1/quests/:questId/contributions` → `build.contributed`; worker cộng tiến độ (cả các mục hoạt động từ BusEvent khác). Đủ **mọi** mục: worker ghi `space_areas`, phát `area.unlocked` → world nạp lại va chạm, gửi `area:unlocked` (bỏ tường chặn, pháo hoa). Không có bước "nhận thưởng" thủ công |
| Nhiệm vụ | Worker phát `quest.progressed` → `quest:progressed` (gộp 1/5 giây) |
| Ví | Worker/api phát `wallet.changed` → `wallet:changed` |
| Tài liệu | `file.added` / `file.removed` / `file.pinned` / `file.unpinned` → `files:changed {zoneId, fileId, change}`; client tải lại danh sách bằng REST |
| Sự kiện | Job nhắc → `meetup.reminded` → `meetup:starting` (nút "Đi tới": client tự tìm đường và gửi `avatar:move`). Tới giờ: `meetup.started` → `meetup:started` (biển trên bản đồ); hết giờ: `meetup:ended` |
| Cảm ơn | `thanks:send` → ack (`refId = thanksId`) + `thanks:given`; phát `thanks.sent`, worker cộng 3 Xu theo luật (hai người cùng ở một zone trong 5 phút gần đây, trần nhận 10 / cho 5 mỗi ngày) |
| Thông báo | Worker ghi `notifications`, phát `notification.created` → `notification:created` |

## 12. Luồng mẫu: vào zone đang khoá

```
Minh (ngoài)            world                    An (trong zone)
 avatar:move ──────────►│ ranh giới zone đang khoá
 ◄── zone:blocked {locked, canKnock:true}
 zone:knock ───────────►│
 ◄── message:acked      │── zone:knocked ─────────► "Minh muốn vào"
                        │◄──────────── zone:answer {userId: Minh, accept:true}
 ◄── zone:knock_answered {accepted, passUntil} ──► (An cũng nhận)
 avatar:move ──────────►│ cho đi qua
 ◄── zone:entered {via: knock, context} (cả space nhận bản không có context)
 ◄── chat:history, media:granted (zone-{zoneId})
```

## 13. BusEvent (Redis Streams)

| Mục | Quy ước |
|---|---|
| Stream | `bus:activity`, consumer group theo app: `worker`; `world:<tên instance>` (mỗi instance world một nhóm riêng, vì các consumer trong cùng nhóm chia nhau event còn mọi instance world cần thấy mọi `member.left` và `zone.configured`; tên instance từ `WORLD_INSTANCE`, mặc định `world-1`) |
| Entry | `XADD bus:activity * type <type> payload <json>`; `payload` là toàn bộ BusEvent (JSON, không MessagePack) |
| Giữ event | Theo **tuổi 7 ngày** (cắt bằng `XADD … MINID ~ <now - 7 ngày>`), không theo số lượng, để worker chậm hay ngừng một thời gian không làm mất event thưởng. Trần an toàn **500 000 entry** (xấp xỉ): vì `XADD` chỉ nhận `MAXLEN` hoặc `MINID`, adapter đọc `XLEN` sau mỗi `XADD` và `XTRIM MAXLEN ~` khi vượt trần; chạm trần là **cảnh báo** (log/callback), không im lặng. Cả 7 ngày và 500 000 là tuỳ chọn có mặc định |
| Giao lại | Handler ném lỗi hoặc payload hỏng thì event ở lại pending và được giao lại sau exponential backoff + full jitter: chờ ngẫu nhiên 0..min(10 phút, 30 giây × 2^n), n = số lần giao đã xảy ra - 1 (lần thử lại đầu n = 0). Công thức dùng chung `fullJitterDelay` (`packages/core/src/rules/backoff.ts`, cùng hàm với "Nối lại" ở §2). Giao ít nhất một lần, nên bên nhận khử trùng bằng `busEventId` |
| Dead-letter | Tối đa **5 lần giao** (lần đầu + 4 lần lại). Lần giao thứ 5 vẫn lỗi thì ghi entry sang stream `<stream>:dead` (ví dụ `bus:activity:dead`) gồm field gốc + `error` (rút gọn) + `deliveries` + `failedAt`, rồi `XACK` ở stream chính. Stream lỗi có giới hạn số entry riêng (mặc định 5000) |
| Envelope | `{busEventId (UUIDv7), type, v: 1, t (epoch ms), spaceId \| null, data}` |
| Tên | `entity.pastTense` |
| Khử trùng | Worker dùng `busEventId` (hoặc khoá suy ra từ nó) làm `idempotencyKey` khi ghi ledger |
| Schema | `packages/protocol/src/bus/index.ts`, `contracts/schemas/<Tên>BusEvent.json`, channel `busActivity` trong `asyncapi.yaml` |

| Nhóm | Event (nguồn) |
|---|---|
| world | `zone.entered`, `zone.left`, `focus.started`, `focus.ended`, `thanks.sent`, `chat.sent` |
| collab | `collab.contributed` |
| api | `focus.confirmed`, `file.added`, `file.opened`, `file.removed`, `file.pinned`, `file.unpinned`, `item.purchased`, `item.moved`, `item.removed`, `item.upgraded`, `zone.configured`, `member.joined`, `member.updated`, `member.left`, `space.deleted`, `look.changed`, `post.created`, `comment.created`, `reaction.added`, `follow.created`, `meetup.created`, `meetup.updated`, `meetup.cancelled`, `vote.opened`, `vote.closed`, `build.contributed` |
| worker | `gathering.ended`, `meetup.started`, `meetup.ended`, `meetup.reminded`, `reward.granted`, `wallet.changed`, `quest.progressed`, `area.unlocked`, `space.level_changed`, `notification.created` |

`thanks.sent` chỉ do world phát (cảm ơn cần biết ai cùng zone, nên chỉ có đường `thanks:send`); `wallet.changed` do cả api (mua, góp quỹ) và worker (thưởng) phát.

## 14. Phiên bản và thay đổi

| Thay đổi | Cần làm |
|---|---|
| Thêm message mới, thêm trường **tuỳ chọn** | Không tăng `PROTOCOL_VERSION`. Bên nhận phải bỏ qua trường lạ (zod `object` mặc định bỏ trường không khai báo) và bỏ qua `type` lạ (client ghi log, không lỗi) |
| Xoá trường, đổi kiểu, đổi nghĩa, đổi định dạng `avatars:delta` | Tăng `PROTOCOL_VERSION`, ghi vào Lịch sử thay đổi; world có thể nhận 2 phiên bản liền kề trong thời gian chuyển (đề xuất) |
| BusEvent phá vỡ tương thích | Tăng `v` của envelope cho type đó |
| Mọi thay đổi | Sửa zod → `bun run contracts` → commit `contracts/`. Test `contracts.test.ts` đỏ nếu quên |

## Lịch sử thay đổi

| Phiên bản | Ngày | Nội dung |
|---|---|---|
| 1 | 17/10/2026 | Bản đầu |
| 2 | 20/10/2026 | §2 ngoại lệ frame > 16 KB; §3 hạn ý định 300 ms; §8 tối đa 3 lần xin vào mỗi 5 phút mỗi zone (chủ dự án duyệt, xem `_decisions.md`) |
| 3 | 02/12/2026 | §3 tốc độ đi 5 ô/giây = 160 px/giây (chủ dự án duyệt, xem `_decisions.md`) |
| 4 | 02/12/2026 | §2 ghi `PROTOCOL_VERSION = 3` (2 là di chuyển gắn tick, 3 là `Look` ba lớp). `Look` trong `space:snapshot`, `avatar:joined`, `avatar:look_changed` đổi từ tám lớp khoá catalog sang `{ body: { itemKey }, outfit: { itemKey, variant }, hair: { itemKey, variant } \| null }` (`13-avatar.md` §6; chủ dự án duyệt, xem `_decisions.md`) |
| 5 | 03/12/2026 | §6: `space:snapshot` có thêm trường tuỳ chọn `zoneAccess` (các `zoneId` người nhận được vào) và thêm message `zone:access_changed`, để client dự đoán đúng việc vào zone `private` và việc mở cửa. Thêm trường tuỳ chọn và message mới nên `PROTOCOL_VERSION` giữ 3 (§14; chủ dự án duyệt, xem `_decisions.md`) |
| 6 | 03/12/2026 | §6, §13: world nhận BusEvent `zone.configured` và, khi `accessChanged`, gửi `zone:access_changed` cho người đang kết nối có danh sách đổi (không đổi schema; việc đã nằm trong hợp đồng của event, xem `_decisions.md`) |
