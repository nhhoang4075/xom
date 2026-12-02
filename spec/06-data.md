# 06 · Dữ liệu: Postgres, Redis, R2

> Tên theo `00-glossary.md`. Nguồn sự thật cho cột và ràng buộc là code: `packages/db/src/schema/*.ts` và migration SQL trong `packages/db/drizzle/`. File này giải thích **vì sao** và **ai ghi**; khi lệch nhau, sửa cho khớp code.
> Mục ghi "(đề xuất)" là thiết kế do agent dữ liệu tự đặt, chờ chủ dự án duyệt.

## 1. Quy ước chung

| Quy ước | Nội dung |
|---|---|
| Công cụ | PostgreSQL 17, Drizzle ORM `0.45.4`, drizzle-kit `0.31.11`, driver `drizzle-orm/bun-sql` (Bun.sql, không thêm gói). |
| Khoá chính | `id uuid` UUIDv7. App sinh bằng `Bun.randomUUIDv7()`; DB có `DEFAULT uuidv7()` (hàm SQL ở migration `0000_extensions`, PG 18 có sẵn hàm cùng tên) cho service viết bằng ngôn ngữ khác. Bảng nối thuần dùng khoá chính ghép, không có `id`: `space_members`, `zone_access`, `space_areas`, `vote_ballots`, `gathering_members`, `quest_progress`, `meetup_rsvps`, `meetup_attendance`, `file_opens`. `items` dùng `item_key`, `collab_docs` dùng `name`. |
| Thời gian | `timestamptz`. Mọi bảng có `created_at`; bảng có sửa thì thêm `updated_at` (Drizzle `$onUpdate`). Bảng chỉ ghi thêm (`ledger_entries`, `thanks`, `chat_messages`, `file_opens`…) không có `updated_at`. "Ngày" (chuỗi, trần thưởng) tính theo múi giờ của user hoặc của xóm (02 §6.5), lưu kiểu `date`. |
| Enum | `pgEnum` dựng từ mảng trong `@xom/protocol/enums` (`packages/db/src/schema/enums.ts`), không gõ lại giá trị. Tên kiểu: số ít, `snake_case` (`role`, `ledger_reason`, `chat_channel`…). Tập giá trị mở hoặc chưa có trong glossary dùng `text` + `CHECK` (ghi ở §9). |
| JSON | Cột `jsonb` khai báo bằng `customType` (`_common.ts`): `jsonb()` gốc của Drizzle bị stringify hai lần với bun-sql. Test kiểm tra `jsonb_typeof = 'object'`. Thứ cần lọc thường xuyên phải là cột riêng. |
| Xoá | Nội dung người dùng xoá mềm bằng `deleted_at` (posts, comments, files, chat_messages, guestbook_entries, spaces). Quan hệ con dùng `ON DELETE CASCADE` theo chủ (space, user) để xoá cứng chạy được khi dọn dữ liệu. |
| Zone cùng space | Mọi bảng có `zone_id` và `space_id` dùng khoá ngoại ghép `(zone_id, space_id) → zones(id, space_id)`: không thể trỏ tới zone của space khác. |
| Index sắp xếp | Index giảm dần khai báo `.desc().nullsFirst()` để khớp `ORDER BY … DESC` của Postgres (nếu không, Postgres không dùng index để sắp). |
| Mỗi bảng một app ghi | Theo `03-architecture.md` §5; chi tiết và ngoại lệ ở §3. |

## 2. Bảng theo nhóm

Cột "Ghi" là app duy nhất được `INSERT/UPDATE/DELETE`. App khác chỉ đọc hoặc phát `BusEvent`.

### Danh tính

| Bảng | Mục đích | Cột chính | Ràng buộc đáng chú ý | Ghi |
|---|---|---|---|---|
| `users` | Tài khoản + hồ sơ | `handle`, `email`, `display_name`, `photo_key`, `bio`, `look` jsonb (`{}` = chưa chọn; còn lại là `Look` ba lớp, `13-avatar.md` §6), `deletion_requested_at`, `deleted_at` | `handle` unique, `^[a-z0-9_]{3,30}$` (đề xuất); `email` unique, chữ thường, chỉ được null sau khi xoá tài khoản | api |
| `user_settings` | `UserSettings`: cài đặt đi theo tài khoản | `user_id` PK/FK, `settings` jsonb (chỉ phần khác mặc định; mặc định nằm trong code), `version` int, `updated_at` | `version` tăng mỗi lần ghi (chống ghi đè giữa hai máy) | api |
| `auth_identities` | Cách đăng nhập | `provider` (`google` · `email` magic link, đề xuất), `provider_subject` | unique `(provider, provider_subject)`, unique `(user_id, provider)`; không lưu mật khẩu | api |
| `refresh_tokens` | Token làm mới xoay vòng | `token_hash` (SHA-256), `family_id`, `expires_at`, `rotated_at`, `revoked_at` | `token_hash` unique; dùng lại token đã xoay ⇒ thu hồi cả `family_id` | api |
| `login_tokens` | Token magic link, dùng một lần | `email`, `token_hash` (SHA-256), `redirect_path?`, `expires_at` (15 phút), `consumed_at` | `token_hash` unique; `email` chữ thường; tiêu bằng một câu UPDATE nguyên tử `WHERE consumed_at IS NULL AND expires_at > now` | api |
| `idempotency_keys` | Kết quả request có `Idempotency-Key` (05 §5), trừ thao tác Xu (dùng `ledger_entries.idempotency_key`) | `user_id`, `key`, `operation_id`, `body_hash` (SHA-256 của body đã chuẩn hoá), `status_code?`, `response?` (jsonb), `created_at`, `completed_at?` | PK `(user_id, key)`; INSERT giữ chỗ trước khi chạy thao tác, ghi `status_code`/`response`/`completed_at` trong cùng transaction | api |
| `connection_tokens` | Token mở WebSocket tới world, dùng một lần | `token_hash` (SHA-256), `user_id`, `space_id`, `expires_at` (30 giây), `consumed_at` | `token_hash` unique; tiêu nguyên tử như trên; không FK `space_id` (hàng sống rất ngắn, quyền thành viên kiểm lại khi tiêu) | api INSERT; world đặt `consumed_at` (ngoại lệ cấp cột, `03` §5) |

### Mạng xã hội

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `follows` | Theo dõi user hoặc space | `follower_id`, `target_kind`, `target_user_id`, `target_space_id` | `target_kind` khớp đúng một cột đích; không tự theo dõi; unique theo cặp | api |
| `posts` | Bài đăng | `author_id`, `space_id?`, `kind` (`text`·`recap`), `body`, `media` jsonb mảng, `audience`, `recap_ref_kind`, `recap_ref_id`, `deleted_at` | `audience` không có mặc định ở DB (api chọn); bài trong xóm chỉ `members`/`public`, bài cá nhân chỉ `followers`/`friends`/`public` (`posts_audience_shape`); `space_id` xoá cứng xóm thì xoá bài theo. Recap phải có `recap_ref_kind ∈ {gathering, meetup, focus_session}` + `recap_ref_id`; text thì không. Index `(author_id, created_at DESC, id DESC)` và `(space_id, …)` cho bảng tin | api |
| `comments` | Bình luận dưới post, meetup, file | `target_kind`, `post_id`/`meetup_id`/`file_id`, `body` | `num_nonnulls(...) = 1` và khớp `target_kind` | api |
| `reactions` | Cảm xúc trên post hoặc comment | `post_id`/`comment_id`, `emoji` | đúng một đích; unique `(đích, user, emoji)` | api |
| `notifications` | Thông báo | `user_id`, `kind`, `space_id?`, `payload` jsonb, `dedupe_key`, `read_at` | `dedupe_key` unique (worker xử lý ít nhất một lần) | worker tạo; api chỉ cập nhật `read_at` và xoá (ngoại lệ, §3) |

Bản nháp recap **không** lưu (đã chốt 18/10/2026): api dựng nháp khi user mở (`GET /recap-drafts/:sourceKind/:sourceId`), chỉ `INSERT` khi user đăng (`POST /posts` kèm `recapSource`). Nhờ vậy `posts` chỉ có một app ghi và bảng tin không phải lọc nháp. Mỗi nguồn có tối đa **một** bài recap còn sống (index unique một phần `posts_recap_source_uniq`): ai đăng trước thì những người có mặt khác thấy bài đó để thả cảm xúc, bình luận. Phần đang sửa dở giữ ở trình duyệt (localStorage) cho tới khi đăng.

### Space

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `spaces` | Xóm | `slug?` (link đẹp từ cấp 3), `name`, `visibility`, `template_key`, `template_version`, `join_policy` (`open`/`approval`, mặc định `open`), `timezone` (IANA, mặc định múi giờ người tạo), `timezone_changed_at`, `created_by`, `deleted_at` | `slug` unique `^[a-z0-9-]{3,40}$`; **đúng một owner** (xem dưới) | api |
| `space_members` | Thành viên + vai trò | PK `(space_id, user_id)`, `role`, `settings` jsonb (`MemberSettings`, chỉ phần khác mặc định), `settings_version` integer, `invite_id?` | index unique một phần `(space_id) WHERE role = 'owner'` (tối đa một) + constraint trigger hoãn tới COMMIT (ít nhất một). Chuyển chủ trong một transaction được | api |
| `space_invites` | Lời mời | `code` unique, `role` (không được `owner`), `max_uses`, `use_count`, `expires_at`, `revoked_at` | `use_count ≤ max_uses` | api |
| `space_areas` | Khu đã mở | PK `(space_id, area_key)`, `unlocked_at`, `quest_id?` | **Chỉ có hàng cho khu đã mở**; sảnh luôn mở, không cần hàng (đề xuất) | worker (công trình xong ở worker) |
| `zones` | Cài đặt zone theo space | `zone_key` (từ Tiled `zone:<key>`), `name`, `privacy`, `mode` | unique `(space_id, zone_key)`; unique `(id, space_id)` làm đích FK ghép. Chỉ Owner/Admin đổi `name` và cài đặt; **không** đổi tên theo sự kiện | api |
| `zone_access` | Danh sách được vào zone `private`. World đọc khi người dùng vào xóm (`loadMemberProfile`) để dựng quyền vào zone của người đó và gửi cho chính người đó trong `space:snapshot.zoneAccess` và `zone:access_changed` (`04-realtime.md` §6) | PK `(zone_id, user_id)`, `granted_by` | | api |

Hàng `zones` tạo khi tạo space, mỗi `zone:<key>` trong map một hàng, `name` mặc định lấy từ template. Thêm zone khi nâng `template_version` thì api bổ sung hàng thiếu.

### Đồ vật

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `items` | Catalog (bản sao của `packages/core/src/catalog/{items,wearables}.ts`) | PK `item_key`, `kind`, `function?`, `layer?`, `name`, `price?` (null = không bán), `footprint_w/h`, `utility`, `scenery`, `min_space_level`, `max_level`, `data` jsonb (phần còn lại của catalog), `retired_at` | furniture: có footprint, không có `layer`; wearable: có `layer` (`body`, `outfit`, `hair`, enum `look_layer`), không có `function`. Không bao giờ xoá hàng | api (chỉ qua seed) |
| `space_items` | Đồ vật của xóm (trên bản đồ hoặc trong kho xóm) | `space_id`, `item_key`, `zone_id?`, `tx?`, `ty?`, `dir`, `stored_at?`, `builtin`, `template_object_key?`, `level` 1–3, `state` jsonb, `placed_by`, `ledger_entry_id?`, `vote_id?` | builtin ⇔ có `template_object_key` và không có `ledger_entry_id`; `ledger_entry_id` unique (một lần mua một món); zone cùng space; **`stored_at` có giá trị ⇔ `tx`, `ty` null** (đồ trong kho xóm), đồ builtin không cất được, đồ trong kho không thuộc zone | api |
| `user_items` | Wearable user sở hữu | `user_id`, `item_key`, `ledger_entry_id?` | unique `(user_id, item_key)`; món đang mặc nằm trong `users.look` | api |

`SpaceItem` `whiteboard`: `collabDocId` = `space_items.id`, nên tên doc là `space/{spaceId}/board/{spaceItemId}` (đề xuất), không cần cột liên kết.

### Kinh tế

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `wallets` | Số dư theo chủ và loại tiền | `owner_kind`, `user_id?`/`space_id?`, `currency`, `balance`, `lifetime_earned` | `CHECK (balance >= 0)`; `owner_kind` khớp đúng một cột chủ; unique `(user_id, currency)`, `(space_id, currency)`. `lifetime_earned` của ví xu của space quyết định **cấp xóm** | api + worker (§3) |
| `ledger_entries` | Sổ cái chỉ ghi thêm | `wallet_id`, `delta ≠ 0`, `balance_after ≥ 0`, `reason` (`ledger_reason`), `idempotency_key`, `ref_kind`/`ref_id`, `actor_id` | `idempotency_key` **unique**; trigger chặn mọi `UPDATE` (sai thì ghi dòng đảo). `balance` của ví luôn bằng tổng `delta` (hàm `findUnbalancedWallets` để kiểm tra) | api + worker (§3) |
| `votes` | Bình chọn mua món lớn từ quỹ | `item_key`, `price` (chốt lúc tạo), `status` (`open`·`passed`·`rejected`·`expired`·`cancelled`, đề xuất), `required_yes`, `closes_at`, `decided_at`, `space_item_id?` | tối đa một vote `open` mỗi `(space, item)`; `decided_at` có ⇔ đã chốt | api |
| `vote_ballots` | Phiếu | PK `(vote_id, user_id)`, `approve` | một phiếu mỗi người, sửa được tới khi đóng | api |

Khoá idempotency: mua đồ dùng `Idempotency-Key` client gửi; thưởng dùng khoá suy ra từ BusEvent (`focus:{focusSessionId}`, `gathering:{gatheringId}:{userId}`…), mỗi dòng thêm hậu tố `:user`, `:fund`, `:xp`. Mua sau khi vote thông qua dùng `vote:{voteId}`.

### Hoạt động

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `focus_sessions` | Phiên tập trung | `user_id`, `space_id`, `zone_id?`, `rhythm`, `started_at`, `last_confirmed_at`, `ended_at`, `end_reason`, `focused_seconds`, `camera_focus_seconds?` | tối đa **một phiên mở mỗi user**; `ended_at` có ⇔ `end_reason` có | world |
| `zone_visits` | Một lần ở trong zone | `space_id`, `zone_id`, `user_id`, `entered_at`, `last_seen_at`, `left_at` | tối đa một lượt mở mỗi `(user, space)`; index `(zone_id, entered_at)`, `(user_id, entered_at DESC)` | world |
| `gatherings` | Tụ họp | `zone_id`, `started_at`, `ended_at`, `peak_members ≥ 3` | tối đa một tụ họp mở mỗi zone | worker |
| `gathering_members` | Ai có mặt trong tụ họp | PK `(gathering_id, user_id)`, `joined_at`, `left_at`, `present_seconds` | | worker |
| `thanks` | Cảm ơn | `from_user_id`, `to_user_id`, `space_id?`, `file_id?`, `note` | không tự cảm ơn | world (`thanks:send`; world biết ai cùng zone 5 phút gần nhất) |
| `streaks` | Chuỗi | `user_id`, `current`, `best`, `last_day` date, `freezes_left` | một hàng mỗi user; `best ≥ current` | worker |
| `quests` | Nhiệm vụ (định nghĩa trong code theo `quest_key`) | `scope` (`user`/`space`), `kind` (`weekly`/`build`), `space_id?`/`user_id?`, `area_key?`, `goal` jsonb `{metric: đích}`, `reward_coins`, `starts_at`, `ends_at`, `completed_at` | `scope` khớp cột chủ; `kind = build` ⇔ có `area_key` và `scope = space`; một công trình mỗi `(space, area)` | worker |
| `quest_progress` | Tiến độ | PK `(quest_id, metric)`, `value` | `metric` `snake_case` | worker |
| `quest_participants` | Người tham gia nhiệm vụ `space` (có đóng góp tiến độ > 0 trong kỳ); thưởng chỉ chia cho họ | PK `(quest_id, user_id)`, `first_contributed_at` | chỉ ghi thêm (đề xuất) | worker |
| `trees` | Cây trong vườn | `space_id`, `user_id`, `focus_session_id` unique, `species`, `state`, `tx/ty?`, `grown_at` | một cây mỗi phiên | worker |
| `guestbook_entries` | Sổ lưu bút | `space_id`, `author_id`, `body` ≤ 500 | | api |

World cập nhật `zone_visits.last_seen_at` của các lượt đang mở theo lô, tối đa 30 giây một lần. World khởi động lại: đóng mọi `zone_visits`/`focus_sessions` còn mở của space nó phụ trách (`left_at` = `last_seen_at`, không nhỏ hơn `entered_at`; `ended_at` = lần cuối thấy kết nối, `end_reason = 'disconnected'`) trước khi nhận kết nối mới.

### Lịch

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `meetups` | Sự kiện | `zone_id?`, `host_id`, `title`, `kind`, `visibility` (`members`·`invited`), `starts_at`, `ends_at`, `rrule?`, `timezone`, `series_ends_at?`, `reserve_zone`, `notes_doc_name?`, `cancelled_at` | `ends_at > starts_at`; giữ chỗ zone cần `zone_id`; index `(space_id, starts_at)`, `(zone_id, starts_at)` | api |
| `meetup_rsvps` | Trả lời (cả chuỗi lặp) | PK `(meetup_id, user_id)`, `answer?`, `invited` | sự kiện `invited`: danh sách mời là các hàng `invited = true`, `answer` null tới khi trả lời (đề xuất) | api |
| `meetup_attendance` | Có mặt thật mỗi lần diễn ra | PK `(meetup_id, occurrence_starts_at, user_id)`, `first_entered_at`, `present_seconds`, `on_time` | tính từ `zone_visits` | worker |

Chống trùng giờ giữ chỗ zone làm ở api; ràng buộc `EXCLUDE` cần extension `btree_gist`, để sau.

### Kiểm duyệt, thông báo đẩy

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `reports` | Báo cáo vi phạm | `reporter_id`, `space_id?`, `target_kind`, `target_id`, `reason`, `note?`, `state`, `resolved_by?`, `resolved_at?` | unique `(reporter_id, target_kind, target_id)` (một người báo một lần); `state <> 'open'` ⇔ có `resolved_at` | api |
| `space_bans` | Người bị cấm khỏi một xóm | PK `(space_id, user_id)`, `banned_by`, `reason?`, `created_at` | bị cấm thì không vào lại bằng link mời | api |
| `push_subscriptions` | Đăng ký Web Push của từng trình duyệt | `user_id`, `endpoint` unique, `p256dh`, `auth`, `created_at`, `last_used_at?` | endpoint hết hạn (410) thì xoá | api |

### Cộng tác

| Bảng | Mục đích | Cột chính | Ràng buộc | Ghi |
|---|---|---|---|---|
| `collab_docs` | Ảnh chụp Yjs | PK `name` = `space/{spaceId}/{kind}/{collabDocId}`, `space_id`, `kind`, `yjs_state` bytea, `text_preview`, `updated_at` | `name` phải khớp `space_id` và `kind` (CHECK regex). Thêm `space_id`, `created_at` so với `_decisions.md` (đề xuất) để xoá theo space | collab |
| `files` | Tài liệu tải lên | `space_id`, `zone_id?`, `folder?`, `name`, `object_key` unique, `size_bytes`, `mime`, `sha256?`, `source`, `pinned`, `uploaded_by`, `completed_at`, `deleted_at`, `deleted_by` | **`zone_id IS NULL` = tủ tài liệu**, có giá trị = kệ của zone đó (cùng space, FK ghép); `source = 'chat'` ⇒ ở tủ; `pinned` chỉ cho file trên kệ. Hàng tạo lúc cấp URL PUT (`completed_at` null = đang tải), xong khi api kiểm tra kích thước thật | api |
| `file_opens` | Lần mở đầu tiên của mỗi người | PK `(file_id, user_id)`, `first_opened_at` | đếm "3 người khác mở" không trùng | api |
| `chat_messages` | Tin nhắn | `channel`, `space_id?`, `zone_id?`, `dm_user_low?`, `dm_user_high?`, `author_id`, `body`, `file_id?`, `edited_at`, `deleted_at` | `space`: chỉ `space_id`; `zone`: `space_id` + `zone_id` (cùng space); `dm`: `dm_user_low < dm_user_high`, không có space, tác giả là một trong hai. Index một phần cho từng kênh `(…, created_at DESC, id DESC)` | world |

DM không gắn với space (đề xuất): nhắn được từ hồ sơ lẫn trong xóm, lịch sử chung một chỗ.

Giới hạn dung lượng (1 GB/space, 25 MB/file, kệ 20/60/∞ file) kiểm tra ở api theo luật trong `packages/core`, không đặt trong DB vì đổi theo cấp xóm.

## 3. Ai ghi: ngoại lệ và quy tắc

| Trường hợp | Quy tắc |
|---|---|
| `wallets`, `ledger_entries` | api **trừ** (mua đồ, nâng cấp, góp quỹ), worker **cộng** (thưởng). Cả hai chỉ đi qua hàm trong `packages/services/economy` (mẫu: `packages/db/src/queries/economy.ts`): một transaction; `SELECT … FOR UPDATE` mọi ví liên quan **theo thứ tự `id` tăng dần** (tránh deadlock); kiểm tra `idempotency_key` **sau** khi khoá (yêu cầu trùng chờ khoá rồi thấy kết quả lần đầu, trả `replayed: true`); ghi ledger và số dư cùng transaction. Unique index và `CHECK (balance >= 0)` là lớp chặn cuối. |
| `notifications` | worker tạo; api chỉ được đặt `read_at` và xoá theo yêu cầu người dùng (đề xuất). |
| `space_items.state` | api sở hữu bảng; world chỉ được cập nhật cột `state` (`item:set_state`). |
| `connection_tokens.consumed_at` | api INSERT; world chỉ đặt `consumed_at` khi tiêu token (hàm `verifyConnectionToken`). |
| `items` | Chỉ script seed (`bun run --filter @xom/db seed`) chạy ở bước release, không có endpoint ghi. |
| Hàng con khi xoá space/user | `ON DELETE CASCADE` do DB làm, không tính là app khác ghi. |

## 4. Use case ghi ví và đọc feed (`packages/services/src/economy`, `packages/services/src/social`)

| Hàm | Làm gì |
|---|---|
| `purchaseSpaceItem(db, { spaceId, itemKey, buyerId, idempotencyKey, placement?: { tx, ty, dir?, zoneId? } })` | Khoá ví quỹ → kiểm tra key → trừ giá → ghi ledger (`purchase`) → tạo `space_items` với `ledger_entry_id`; không có `placement` thì món vào kho xóm (`stored_at = now()`). Thiếu tiền: `InsufficientFundsError`. |
| `grantReward(db, { userId, spaceId, reason, coins, xp, idempotencyKey })` | Phần quỹ theo `fundShare` (02 §3.4: 20%, làm tròn nửa lên) vào quỹ (`fund_share`), phần còn lại cho user, XP cho user; một transaction. Trần và giảm dần tính trước ở `packages/core/rules`. |
| `adjustWallet` | Điều chỉnh tay (`adjustment`), cùng luật khoá. |
| `feedPage(db, userId, { cursor, limit })` | Bài của mình + người mình theo dõi + space mình theo dõi, keyset `(created_at, id) < cursor`, lấy dư 1 hàng để biết còn trang. Cursor mờ đục (base64url). |
| `findUnbalancedWallets` | Đối soát `balance` với tổng ledger; chạy hằng đêm ở worker (đề xuất). |

## 5. Redis

Redis chỉ giữ thứ **mất được** hoặc dựng lại được; sự thật nằm ở Postgres. Trạng thái tạm (khoá phòng, xin vào, nhịp chung, presence) **không có bảng**.

| Khoá | Kiểu | Nội dung | TTL | Ghi |
|---|---|---|---|---|
| `presence:{spaceId}` | hash | `userId` → JSON `{state, activity?, zoneId?, connectedAt}` | làm mới mỗi 30 s, `EXPIRE` 90 s; world xoá trường khi ngắt | world |
| `feed:{userId}` | list | id bài trang đầu bảng tin, mới nhất trước, giữ 200 (`LTRIM`) | 10 phút; xoá khi người đó theo dõi/bỏ theo dõi | api |
| `cap:{userId}:{yyyymmdd}:{reason}` | string (số) | đếm lần/số Xu đã thưởng trong ngày theo lý do (ngày theo múi giờ của user) | 48 giờ | worker |
| `cap:{userId}:{yyyyww}:{reason}` | string (số) | trần theo tuần (file chia sẻ 3/tuần, tổ chức sự kiện 2/tuần) (đề xuất) | 8 ngày | worker |
| `ratelimit:{scope}:{key}` | string (số) | đếm request theo cửa sổ cố định, ví dụ `ratelimit:ip:{ip}:auth`, `ratelimit:user:{userId}:chat` | bằng độ dài cửa sổ | app nhận request |
| `rhythm:{zoneId}` | hash | `rhythm`, `startedAt` (epoch ms), `startedBy` | hết khi zone trống + 10 phút, hoặc khi tắt | world |
| `zonelock:{zoneId}` | hash | `lockedBy`, `lockedAt`; mở khi người cuối rời zone (đề xuất tên khoá) | không TTL; world xoá; quét dọn khi world khởi động | world |
| `knock:{zoneId}:{userId}` | string | JSON `{knockId, t}` của một lần xin vào (đề xuất tên khoá) | 60 s (hết hạn = `expired`) | world |
| `zonepass:{zoneId}:{userId}` | string | được chấp nhận vào zone đang khoá (đề xuất) | xoá khi rời zone; TTL dự phòng 12 giờ | world |
| `bus:activity` | stream | `BusEvent` giữa các service; consumer group `worker` | giữ theo tuổi 7 ngày (`XADD … MINID ~`), trần an toàn 500 000 entry (`XTRIM MAXLEN ~`, chạm trần thì cảnh báo) | api, world, collab, worker |
| `bus:activity:dead` | stream | event giao 5 lần vẫn lỗi (field gốc + `error`, `deliveries`, `failedAt`); xem `04-realtime.md` §13 | giới hạn số entry riêng (`XADD … MAXLEN ~`, mặc định 5000) | adapter EventBus (consumer đang xử lý) |
| `bull:*` | (BullMQ) | job nội bộ của worker | BullMQ tự quản lý | worker |

Pub/sub cho đẩy realtime (worker → world: `wallet:changed`, thông báo) dùng kênh `pubsub:user:{userId}` và `pubsub:space:{spaceId}` (đề xuất). Redis mất dữ liệu: presence tự dựng lại khi client kết nối lại; khoá phòng và nhịp chung mất (chấp nhận được); trần thưởng mất ⇒ worker có thể thưởng dư trong ngày đó, `idempotency_key` vẫn chặn thưởng trùng.

## 6. R2

Một bucket mỗi môi trường (`xom-staging`, `xom-prod`), phục vụ qua `files.xom.app` bằng URL ký ngắn hạn sau khi api kiểm tra quyền. Object key: chữ thường, không dấu, không chứa tên gốc của file (tên gốc nằm ở `files.name`).

| Loại | Object key | Ghi chú |
|---|---|---|
| Ảnh đại diện user | `users/{userId}/photo/{uuidv7}.webp` (hoặc `.jpg`) | `users.photo_key` trỏ tới; ảnh mới = key mới (cache vĩnh viễn được). Trình duyệt cắt vuông 512×512, xuất WebP; trình duyệt không xuất được WebP thì xuất JPEG và key đuôi `.jpg`. Đuôi key phải khớp `Content-Type` của object |
| Ảnh xóm | `spaces/{spaceId}/photo/{uuidv7}.webp` | `spaces.photo_key` |
| File trong tủ/kệ | `spaces/{spaceId}/files/{fileId}` | không đuôi; `Content-Type` và `Content-Disposition` đặt lúc ký URL |
| Ảnh trong bài đăng | `users/{userId}/posts/{uuidv7}.webp` | trong `posts.media` |
| Bản đồ template | `templates/{templateKey}/v{version}/map.json` + tileset | tĩnh, sinh từ repo khi deploy |
| Bản ghi (máy quay, P2) | `spaces/{spaceId}/recordings/{uuidv7}.mp4` | |
| Thẻ chia sẻ recap | `users/{userId}/cards/{postId}.png` | dựng lại được, vòng đời 90 ngày (đề xuất) |

Vòng đời:

- File xoá mềm (`files.deleted_at`): ẩn ngay; job worker xoá object R2 và xoá cứng hàng sau **30 ngày**.
- `files` có `completed_at` null quá 24 giờ (tải dở): job xoá object và hàng.
- Ảnh đại diện cũ: xoá khi đổi ảnh (sau khi ghi DB thành công).

## 7. Migration và seed

| Quy tắc | Nội dung |
|---|---|
| Sinh | Sửa `packages/db/src/schema/*.ts` → `bun run --filter @xom/db generate` (= `drizzle-kit generate`) → đọc SQL sinh ra → commit cùng PR. SQL không khai báo được bằng Drizzle (hàm, trigger) viết trong migration `--custom`. CI chạy `generate` và báo lỗi nếu còn thay đổi chưa commit (đề xuất). |
| Áp dụng | `bun packages/db/src/migrate.ts` (migrator của `drizzle-orm/bun-sql`, bọc `pg_advisory_lock`) ở bước release trên Railway, trước khi app mới nhận traffic. Không dùng `drizzle-kit migrate`/`push`. |
| Chỉ thêm | Migration đã lên staging thì không sửa. Thêm bảng, cột (nullable hoặc có default), index (`CONCURRENTLY` cho bảng lớn, migration riêng), giá trị enum (`ALTER TYPE … ADD VALUE`: giá trị mới chưa dùng được trong cùng transaction, nên tách migration). |
| Đổi/xoá nhiều bước | Đổi tên hoặc kiểu cột: (1) thêm cột mới, app ghi cả hai; (2) backfill; (3) app đọc cột mới; (4) release sau mới xoá cột cũ. Xoá cột/bảng: ngừng dùng ở một release, xoá ở release sau. Bỏ giá trị enum: tạo kiểu mới rồi đổi cột, không xoá trực tiếp. |
| Seed | `items` seed từ catalog code mỗi lần deploy (upsert, món không còn trong code thì đặt `retired_at`). Dữ liệu mẫu cho local (user, space mẫu) ở script riêng của app, không chạy trên staging/production. |
| Test | Test chạm DB dùng database riêng (`xom_contract_test` của `packages/db`, tạo lại mỗi lần chạy), không dùng DB dev. |

## 8. Sao lưu, xoá dữ liệu, giữ dữ liệu

**Sao lưu**: Postgres production sao lưu hằng ngày, giữ 7 bản (PRD v1); thử khôi phục vào staging mỗi tháng (đề xuất). Redis không sao lưu. R2 không sao lưu riêng; file xoá mềm còn 30 ngày.

**Xoá tài khoản** (PRD v1: "Người dùng xoá được tài khoản và toàn bộ dữ liệu"), đề xuất:

1. User yêu cầu → `users.deletion_requested_at = now()`, thu hồi mọi `refresh_tokens`, ẩn hồ sơ. Đổi ý được trong **7 ngày**.
2. Hết hạn, worker (job) chạy một transaction:
   - xoá cứng: `auth_identities`, `refresh_tokens`, `user_settings`, `follows` (cả hai chiều), `posts`, `comments`, `reactions`, `notifications`, `user_items`, ví của user (ledger của ví đó xoá theo cascade: ngoại lệ duy nhất với sổ cái chỉ ghi thêm), `focus_sessions`, `zone_visits`, `trees`, `streaks`, `quest_progress`/`quests` cá nhân, `meetup_rsvps`, `meetup_attendance`, `file_opens`, `thanks`, `chat_messages` của user, `guestbook_entries`, `space_members`;
   - file user tải lên: xoá mềm (vào vòng 30 ngày);
   - xóm user là owner: chuyển owner cho admin lâu nhất, không có thì cho thành viên lâu nhất; không còn ai thì xoá space;
   - giữ lại: dòng `ledger_entries` của **quỹ xóm** (`actor_id` giữ nguyên, trỏ tới tombstone; trigger chặn `UPDATE` sổ cái nên không đặt null), `space_items.placed_by` → null;
   - `users` thành tombstone: `email`, `photo_key`, `bio` = null, `handle = 'deleted_' || left(id::text, 8)`, `display_name = 'Người dùng đã xoá'`, `deleted_at = now()`. Giữ hàng để khoá ngoại của dữ liệu chung (meetup đã tổ chức, vote) không vỡ.
3. Ảnh đại diện trên R2 xoá ngay ở bước 2.

**Xoá space**: owner yêu cầu → `spaces.deleted_at`; sau 30 ngày xoá cứng hàng `spaces` (cascade mọi bảng con, kể cả ví quỹ và sổ quỹ) và object `spaces/{spaceId}/` trên R2 (đề xuất).

**Giữ dữ liệu bao lâu** (đề xuất):

| Dữ liệu | Giữ |
|---|---|
| `chat_messages` kênh zone, space | 180 ngày (UI chỉ hiện 24 giờ / 50 tin khi vào zone) |
| `chat_messages` DM | tới khi một trong hai xoá tài khoản |
| `zone_visits` | 400 ngày (đủ cho Xóm Wrapped cả năm), sau đó xoá; số liệu tổng hợp nằm ở `gatherings`, `meetup_attendance` |
| `notifications` | 90 ngày |
| `refresh_tokens` hết hạn/thu hồi | xoá sau 30 ngày |
| `login_tokens`, `connection_tokens` hết hạn hoặc đã dùng | xoá sau 1 ngày |
| `idempotency_keys` | xoá sau 24 giờ (`created_at`) |
| `ledger_entries`, `wallets` | vĩnh viễn (trừ khi xoá tài khoản/space) |
| Nội dung xoá mềm (posts, comments, files…) | xoá cứng sau 30 ngày |

## 9. Đề xuất bổ sung glossary / enums

| Tên | Giá trị | Đang dùng ở |
|---|---|---|
| `AUTH_PROVIDERS` | `google`, `email` | `auth_identities.provider` (đang là `text` + CHECK) |
| `VOTE_STATUSES` | `open`, `passed`, `rejected`, `expired`, `cancelled` | `votes.status` |
| `RECAP_SOURCES` | `gathering`, `meetup`, `focus_session` | `posts.recap_ref_kind` |
| Khoá Redis | `zonelock:{zoneId}`, `knock:{zoneId}:{userId}`, `zonepass:{zoneId}:{userId}`, `cap:{userId}:{yyyyww}:{reason}`, `pubsub:user:{userId}`, `pubsub:space:{spaceId}` | §5 |

Khi các enum trên vào `packages/protocol/src/enums.ts`, đổi cột sang `pgEnum` bằng migration mới.

## 10. Mâu thuẫn và việc cần chốt

- Đã chốt (v0.2): `space_areas` → worker; `thanks` → world; `notifications.read_at` (api) và `space_items.state` (world) là ngoại lệ cấp cột, ghi trong `03` §5.
- Tài liệu cũ (`docs/index.html`) để `wallets` khoá theo `(account_type, account_id)` và có cột `version`; ở đây dùng hai cột FK + khoá dòng, không cần `version`. Ledger cũ có `currency` trên dòng; ở đây suy ra từ ví.
- PRD v1 có đăng nhập mật khẩu (argon2); `03` §4 chỉ có Google + magic link, nên không có cột mật khẩu.
- **Việc để sau (ghi 18/10/2026):** chưa có bảng lưu việc **chặn người dùng** (F-SOC-10, P1; luật ở `02-domain.md` §5). Khi làm: thêm bảng `user_blocks (blocker_id, blocked_id, created_at)` (api ghi, PK theo cặp, không tự chặn), rồi thêm điều kiện chặn hai chiều vào `canReadPost`, DM, theo dõi và gợi ý.

## Lịch sử thay đổi

- v0.1 (17/10/2026): bản đầu, 39 bảng, migration `0000_extensions`, `0001_init`, `0002_guards`.
- v0.2 (17/10/2026): thêm `reports`, `space_bans`, `push_subscriptions` (`0003_moderation`); `space_items` có kho xóm: `stored_at`, `tx`/`ty` được null (`0004_item_storage`). Tổng 42 bảng.
- v0.3 (18/10/2026): bản nháp recap không lưu (đã chốt); mỗi nguồn tối đa một bài recap (`0005_recap_unique`).
- v0.4 (18/10/2026): `posts.audience` (`post_audience`), ràng buộc `posts_audience_shape`, `posts.space_id` đổi sang `ON DELETE CASCADE` (`0006_post_audience`, điền giá trị cho bài cũ).
- v0.5 (22/10/2026): thêm `idempotency_keys` cho Idempotency-Key ngoài thao tác Xu (05 §5; chủ dự án duyệt, xem `_decisions.md`). Migration làm cùng PR của issue #50.
- v0.6 (22/10/2026): ảnh đại diện nhận thêm key `.jpg` khi trình duyệt không xuất được WebP (§6; chủ dự án duyệt, xem `_decisions.md`).
- v0.7 (02/12/2026): `look_layer` từ tám giá trị còn `body`, `outfit`, `hair`; `users.look` không đúng dạng ba lớp thành `{}`; món `wearable` cũ đánh dấu `retired_at` và chuyển sang lớp mới gần nhất, không xoá hàng nào (`0014_avatar_look_layers`; chủ dự án duyệt, xem `_decisions.md`).
- v0.8 (03/12/2026): hàng `zone_access` không còn "hoãn": world đã đọc bảng này và gửi danh sách cho client (không đổi schema; chủ dự án duyệt, xem `_decisions.md`).
