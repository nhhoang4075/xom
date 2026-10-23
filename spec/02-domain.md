# 02 · Luật nghiệp vụ

> Tên theo `00-glossary.md`. Tính năng và tiêu chí nghiệm thu: `01-product.md`.
> **Contract máy đọc được**: `packages/core/src/rules/*` (hằng số + hàm thuần, có `bun test`) và `packages/core/src/catalog/items.ts`. Bảng ở đây và code phải khớp; sửa một bên thì sửa cả hai trong cùng PR.
> "(đề xuất)" = mặc định do spec đặt, chủ dự án duyệt, cân bằng lại sau beta. Không ghi = đã chốt ở `_decisions.md`.

## 1. Nguyên tắc

| # | Nguyên tắc | Hệ quả |
|---|---|---|
| 1 | Server quyết định | Quyền, vị trí, Xu, thưởng do server tính; client gửi ý định. Thưởng do worker tính từ `BusEvent`, không bao giờ nhận "tôi được +10" từ client |
| 2 | Không phạt người dùng | Không đo phím/chuột, không bắt tab hiện. Chống gian bằng trần, giảm dần, idempotency, tài khoản mới trần thấp |
| 3 | Hợp tác trước cạnh tranh sau | Thưởng lớn nhất là của xóm. Không bảng xếp hạng cá nhân toàn hệ thống |
| 4 | Cốt lõi miễn phí | Proximity, zone, bảng trắng, ghi chú, chat, tủ tài liệu, lịch, phiên tập trung không bao giờ cần Xu |
| 5 | Ngày = múi giờ của người đó | "Ngày" và "tuần" (thứ Hai đầu tuần) của luật cá nhân tính theo múi giờ hiệu lực của user (`UserSettings.timeZone`, §6.1); luật của cả xóm tính theo múi giờ của xóm (`spaces.timezone`, §6.5). Mặc định `Asia/Ho_Chi_Minh`. Hàm thuần nhận múi giờ làm tham số (`rules/time.ts`) |

## 2. Quyền

### 2.1 Ma trận vai trò × hành động

Mã hành động khớp `PERMISSION_ACTIONS` trong `rules/permissions.ts`; server gọi `can(role, action, ctx)`.
✅ được · ❌ không · ◐ được khi thoả điều kiện ở cột cuối.

| Hành động | Mã | Owner | Admin | Member | Guest | Điều kiện ◐ |
|---|---|---|---|---|---|---|
| Sửa tên, mô tả, ảnh, visibility xóm | `space.update` | ✅ | ✅ | ❌ | ❌ | |
| Xoá xóm, chuyển chủ, đổi mẫu | `space.delete` `space.transfer` `space.change_template` | ✅ | ❌ | ❌ | ❌ | |
| Xem thống kê | `space.view_stats` | ✅ | ✅ | ❌ | ❌ | |
| Xem sổ quỹ | `space.view_ledger` | ✅ | ✅ | ✅ | ❌ | |
| Tạo lời mời | `member.invite` | ✅ | ✅ | ◐ | ❌ | Cài đặt xóm "Thành viên được mời" bật (mặc định bật, đề xuất). Mặc định tối đa 100 lượt dùng (`INVITE.maxUses`) và hạn 7 ngày; người tạo chọn được số khác (tối đa 1000) hoặc không giới hạn |
| Đổi vai trò | `member.set_role` | ◐ | ◐ | ❌ | ❌ | Owner: mọi vai trò trừ owner (chuyển chủ dùng `space.transfer`). Admin: chỉ member ↔ guest |
| Mời ra, chặn khỏi xóm | `member.kick` `member.ban` | ◐ | ◐ | ❌ | ❌ | Chỉ với người vai trò thấp hơn mình |
| Tắt mic người khác | `member.mute` | ◐ | ◐ | ◐ | ◐ | Owner/Admin: người thấp hơn. Chủ sự kiện đang diễn ra: member/guest trong zone của sự kiện |
| Báo cáo người, bài, file | `member.report` `file.report` | ✅ | ✅ | ✅ | ✅ | |
| Đổi tên phòng, cài đặt phòng (privacy, mode) | `zone.rename` `zone.configure` | ✅ | ✅ | ❌ | ❌ | Tên phòng **không** đổi theo sự kiện |
| Quản lý `zone_access`, trình chỉnh map | `zone.manage_access` `zone.edit_map` | ✅ | ✅ | ❌ | ❌ | `zone.manage_access`: hoãn, chưa làm giai đoạn này (chủ dự án chốt 23/10/2026, xem `_decisions.md`) |
| Khoá phòng | `zone.lock` | ◐ | ◐ | ◐ | ❌ | Đang đứng trong zone; zone `open` |
| Mở khoá | `zone.unlock` | ✅ | ✅ | ◐ | ❌ | Member: đang trong zone |
| Xin vào | `zone.knock` | ✅ | ✅ | ✅ | ✅ | Đứng ngoài zone đang khoá |
| Chấp nhận/từ chối xin vào | `zone.answer_knock` | ◐ | ◐ | ◐ | ◐ | Đang trong zone |
| Vào thẳng phòng khoá | `zone.bypass_lock` | ✅ | ✅ | ◐ | ◐ | Chủ/khách mời của sự kiện đang diễn ra ở zone (sự kiện `members`: người trả lời Tham gia). Owner/Admin vào thẳng thì người trong phòng được báo |
| Vào zone riêng tư | (`decideZoneEntry`) | ✅ | ✅ | ◐ | ◐ | Có trong `zone_access`. Zone `private`: hoãn, chưa làm giai đoạn này (chủ dự án chốt 23/10/2026, xem `_decisions.md`) |
| Nói trên sân khấu | `zone.stage_speak` | ✅ | ✅ | ◐ | ◐ | Chủ sự kiện, hoặc được mời lên |
| Điều hành sân khấu | `zone.stage_manage` | ✅ | ✅ | ◐ | ❌ | Chủ sự kiện đang diễn ra |
| Bật nhịp chung | `zone.rhythm_start` | ◐ | ◐ | ◐ | ❌ | Đang trong zone |
| Dừng nhịp chung | `zone.rhythm_stop` | ✅ | ✅ | ◐ | ◐ | Người bật; hoặc người trong zone khi người bật đã rời zone |
| Góp Xu vào quỹ | `fund.contribute` | ✅ | ✅ | ✅ | ❌ | Khách không có ví |
| Mua thẳng từ quỹ | `fund.purchase` | ◐ | ◐ | ❌ | ❌ | Giá ≤ 500 Xu |
| Đề xuất mua (bình chọn), bắt đầu công trình | `vote.create` | ◐ | ◐ | ◐ | ❌ | Tài khoản ≥ 3 ngày |
| Bỏ phiếu | `vote.cast` | ◐ | ◐ | ◐ | ❌ | Tài khoản ≥ 3 ngày, có trong danh sách chốt lúc mở bình chọn |
| Đặt, di chuyển, cất, nâng cấp đồ vật | `item.place` `item.move` `item.store` `item.upgrade` | ✅ | ✅ | ❌ | ❌ | Tủ tài liệu, tấm lịch: di chuyển được, không cất/xoá |
| Bật máy quay | `recorder.start` | ◐ | ◐ | ◐ | ❌ | Mọi người trong zone đồng ý; member phải là chủ sự kiện |
| Xem file | `file.view` | ◐ | ◐ | ◐ | ◐ | File kệ zone riêng tư: như quyền vào zone |
| Tải file lên | `file.upload` | ✅ | ✅ | ◐ | ❌ | Kệ zone riêng tư: có quyền vào zone |
| Xoá file | `file.delete` | ✅ | ✅ | ◐ | ❌ | File của mình |
| Ghim file lên tường, ẩn file bị báo cáo | `file.pin` `file.hide` | ✅ | ✅ | ❌ | ❌ | |
| Xem sự kiện | `meetup.view` | ✅ | ✅ | ◐ | ◐ | Sự kiện riêng (`invited`): chủ và khách mời; người khác chỉ thấy khối "Sự kiện riêng" + giờ (đề xuất) |
| Tạo sự kiện | `meetup.create` | ✅ | ✅ | ✅ | ❌ | |
| Sửa, huỷ sự kiện | `meetup.update` | ✅ | ✅ | ◐ | ❌ | Chủ sự kiện |
| Giữ chỗ zone cho sự kiện | `meetup.reserve_zone` | ✅ | ✅ | ◐ | ❌ | Có quyền vào zone đó |
| Trả lời sự kiện | `meetup.rsvp` | ✅ | ✅ | ✅ | ✅ | Thấy được sự kiện |
| Chat kênh xóm | `chat.send_space` | ✅ | ✅ | ✅ | ✅ | |
| Chat kênh phòng | `chat.send_zone` | ◐ | ◐ | ◐ | ◐ | Đang đứng trong zone |
| Xoá tin người khác | `chat.delete_others` | ✅ | ✅ | ❌ | ❌ | |
| Viết sổ lưu bút | `guestbook.write` | ❌ | ❌ | ❌ | ◐ | Người ghé xóm công khai, không phải thành viên |
| Xoá lời trong sổ lưu bút | `guestbook.delete` | ✅ | ✅ | ❌ | ❌ | |

### 2.2 Quyền vào zone (`decideZoneEntry`)

> Bước 1 (zone `private` và `zone_access`) hoãn, chưa làm giai đoạn này (chủ dự án chốt 23/10/2026, xem `_decisions.md`). Giai đoạn này mọi zone là `open`: ai là thành viên cũng vào được, trừ khi có sự kiện riêng (bước 2) hoặc zone đang bị khoá (bước 3-5). Nếu làm lại sau này, đề xuất đã bàn: không đưa người đang ở trong zone ra khi đổi quyền, và người ngoài danh sách được bấm Xin vào.

World xét theo thứ tự, dừng ở luật đầu tiên chặn:

| Bước | Điều kiện | Kết quả |
|---|---|---|
| 1 | Zone `private`, không phải Owner/Admin, không có trong `zone_access` | Chặn `private`, không có nút Xin vào |
| 2 | Sự kiện `invited` đang diễn ra, có giữ chỗ zone; không phải Owner/Admin, không phải chủ/khách mời | Chặn `meetup_invited_only`, không có nút Xin vào |
| 3 | Zone đang khoá; Owner/Admin | Vào, báo người trong phòng "Admin Hùng đã vào" |
| 4 | Zone đang khoá; khách mời sự kiện đang diễn ra hoặc được chấp nhận xin vào (còn hạn) | Vào |
| 5 | Zone đang khoá | Chặn `locked`, hiện nút **Xin vào** |
| 6 | Còn lại | Vào |

- `zone_access` lưu theo user (Owner/Admin luôn vào được). Bị gỡ quyền khi đang ở trong: world đưa avatar ra ô ngoài cửa gần nhất ≤ 2 s.
- Sự kiện `members` có giữ chỗ zone: chỉ hiện "Đang có lịch: …", không chặn ai.

### 2.3 Vào xóm (`visibility`, `joinPolicy`)

Hai trục riêng (chủ dự án chốt 23/10/2026): `visibility` quyết định ai *thấy* xóm, `joinPolicy` quyết định vào *thế nào*.

| `visibility` | Nhãn trên giao diện | Thấy ở đâu | Vào bằng |
|---|---|---|---|
| `public` | Công khai | Trang Khám phá | `joinPolicy` hoặc lời mời |
| `unlisted` | Chỉ ai có link | Không hiện ở Khám phá; có link/slug mới thấy | `joinPolicy` hoặc lời mời |
| `private` | Riêng tư | Chỉ thành viên và người được mời | **Chỉ lời mời** (không có `joinPolicy`, không có duyệt) |

- `joinPolicy` (`public` và `unlisted`): `open` (tự vào ngay, mặc định) · `approval` (phải được Owner/Admin duyệt). Lời mời hợp lệ cho vào thẳng, không qua duyệt.
- Lời mời (link/mã, hạn dùng, số lượt, thu hồi) dùng được ở cả ba loại `visibility`.
- Luồng xin/duyệt của `approval` (chủ dự án duyệt thiết kế 24/10/2026, xem `_decisions.md`): người xin gửi `JoinRequest` bằng `createJoinRequest` (`POST /spaces/:spaceId/join-requests`); `POST /spaces/:spaceId/members` (`joinSpace`) luôn trả `Member`/201 và ở xóm `approval` bị từ chối (403). Owner/Admin chấp nhận hoặc từ chối trong tab "Yêu cầu tham gia". Lời mời hợp lệ vẫn vào thẳng và kết thúc yêu cầu đang chờ của người đó.
- Số thành viên tối đa của xóm: `Template.maxMembers` (mặc định 50 cho cả bốn mẫu, đề xuất). Đây là tổng số thành viên, khác số người đang ở cùng lúc trong bản đồ.

## 3. Kinh tế Xu

### 3.1 Bảng thưởng

Hằng số: `REWARD_RULES` trong `rules/economy.ts`.

| `RewardReason` | Xu | Giới hạn số lần | Điều kiện | Tính trần ngày | Khoá idempotency |
|---|---|---|---|---|---|
| `focus` | theo phút (§3.2) | — | Phiên đã kết thúc; phút được tính | ✅ | `focus:{focusSessionId}:{userId}` (+`:{day}` khi qua đêm) |
| `gathering` | 15 | 3/ngày | Có mặt ≥ 30 phút trong tụ họp (§4.5) | ✅ | `gathering:{gatheringId}:{userId}` |
| `thanks` | 3 (người nhận) | Nhận 10/ngày (tài khoản mới 5), cho 5/ngày, mỗi cặp A→B 2/ngày (đề xuất) | Cùng ở một zone trong 5 phút gần nhất; không tự cảm ơn | ✅ | `thanks:{thanksId}:{toUserId}` |
| `collab_contribution` | 5 | 1/tụ họp | Sửa bảng trắng/ghi chú trong zone của tụ họp, trong giờ tụ họp, ≥ 20 cập nhật Yjs (đề xuất) | ✅ | `collab_contribution:{gatheringId}:{userId}` |
| `file_shared` | 5 | 3/tuần | ≥ 3 người khác mở file trong 7 ngày kể từ lúc tải lên | ✅ | `file_shared:{fileId}:{userId}` |
| `meetup_hosted` | 30 | 2/tuần | ≥ 5 người có mặt, không tính chủ | ✅ | `meetup_hosted:{meetupId}:{occurrence}:{userId}` |
| `meetup_on_time` | 5 | 3/ngày (đề xuất) | Trả lời Tham gia và vào zone trong [−10, +5] phút quanh giờ bắt đầu | ✅ | `meetup_on_time:{meetupId}:{occurrence}:{userId}` |
| `streak` | 5 → 20 (§4.6) | 1/ngày | Ngày đạt chuỗi | ❌ | `streak:{day}:{userId}` |
| `quest` | 50–300 theo nhiệm vụ | 1/nhiệm vụ | Hoàn thành nhiệm vụ | ❌ | `quest:{questId}:{userId}` |

Thứ tự worker áp luật cho một lần thưởng: (1) điều kiện nguồn → (2) giới hạn số lần (`withinCountLimit`, đếm ở Redis `cap:{userId}:{yyyymmdd}:{reason}`, tuần dùng khoá tuần) → (3) trần ngày chung (`applyDailyCap`) → (4) chia quỹ (`splitReward`) → (5) ghi ledger trong một transaction. Kết quả 0 Xu thì không ghi dòng nào nhưng vẫn ghi nhận đã xét (để không xét lại).

### 3.2 Phiên tập trung: công thức giảm dần

Đã chốt: 1 Xu / 5 phút, giảm dần sau 3 giờ/ngày, có trần ngày. Mức giảm và trần là đề xuất.

| Phút được tính trong ngày (múi giờ của user) | Tốc độ | Xu tối đa của bậc |
|---|---|---|
| 0 – 180 | 1 Xu / 5 phút | 36 |
| 180 – 300 | 1 Xu / 10 phút | 12 |
| > 300 | 0 | 0 |
| **Trần ngày** | | **48** |
| Tài khoản mới (< 3 ngày): 0 – 120, sau đó 0 | 1 Xu / 5 phút | **24** |

- `focusXuForDayMinutes(m) = ⌊min(m,180)/5⌋ + ⌊max(0, min(m,300) − 180)/10⌋`.
- Thưởng một phiên = `f(trước + phiên) − f(trước)` (luỹ kế theo ngày, nên phút lẻ của nhiều phiên cộng dồn, không mất do làm tròn).
- "Phút được tính" = phút pha **work** trong [bắt đầu, kết thúc được tính] (§4.1). Giờ nghỉ của nhịp 25/5, 50/10 không tính (đề xuất). Phiên qua nửa đêm chia theo ngày của user (`focusMinutesByDay`, theo múi giờ hiệu lực của user tại thời điểm từng đoạn).
- Phút đo tập trung bằng camera (F-MED-08) **không** ảnh hưởng Xu.

### 3.3 Trần ngày chung và tài khoản mới

| Mục | Thường | Tài khoản mới (< 3 ngày kể từ tạo tài khoản) |
|---|---|---|
| Trần Xu gộp/ngày (các lý do "tính trần ngày") | 150 (đề xuất) | 60 (đề xuất) |
| Tập trung | 48 | 24 |
| Nhận cảm ơn | 10 lần/ngày | 5 lần/ngày (đề xuất) |
| Bỏ phiếu, đề xuất mua | được | không (đề xuất) |

Ước lượng: người sinh hoạt chăm ~3 giờ/ngày được 80–130 Xu; nhóm 6 người góp ~1.000 Xu/tuần vào quỹ (đủ một khu nhỏ mỗi 1–2 tuần).

### 3.4 Chia quỹ và XP

| Luật | Giá trị |
|---|---|
| Phần vào quỹ xóm | `fundShare(x) = ⌊(20x + 50)/100⌋` (20%, làm tròn nửa lên): 1→0, 2→0, 3→1, 5→1, 15→3, 30→6, 48→10 (cách làm tròn: đề xuất) |
| Quỹ nào | Space nơi hoạt động diễn ra (`spaceId` của `BusEvent`). Chuỗi: space của hoạt động làm đạt ngày. Không gắn space (hiếm) thì không chia |
| Ví user | `x − fundShare(x)` |
| XP | = `x` (toàn bộ Xu gộp, không trừ phần quỹ). Không tiêu được, không giảm |
| Góp thêm | Thành viên chuyển Xu cá nhân vào quỹ (`fund_contribution`, ≥ 1 Xu). Tính vào tổng góp (cấp xóm) |
| Tổng góp (`totalContributed`) | Σ `fund_share` + Σ `fund_contribution` của space. Tiêu quỹ, hoàn tiền không làm giảm |

Ba dòng ledger mỗi lần thưởng: ví user (`reason`), quỹ (`fund_share`, key `…:fund`), XP (`reason`, `currency: xp`, key `…:xp`).

### 3.5 Cấp user (đề xuất)

XP luỹ kế cần cho cấp n: **50 · n · (n − 1)**, tối đa cấp 99 (`userLevel`, `xpForLevel`).

| Cấp | 2 | 3 | 5 | 10 | 20 | 30 |
|---|---|---|---|---|---|---|
| XP | 100 | 300 | 1.000 | 4.500 | 19.000 | 43.500 |

Cấp chỉ để hiển thị trên hồ sơ, không mở khoá tính năng.

### 3.6 Cấp xóm

`spaceLevel(totalContributed)` trong `rules/progression.ts`.

| Cấp | Tổng góp | Ô đặt đồ | Bảng trắng tối đa | Khu mở thêm | Dung lượng tủ | Sân khấu | Đặc quyền |
|---|---|---|---|---|---|---|---|
| 1 | 0 | 12 | 1 | 1 (đề xuất) | 1 GB | 50 (đề xuất) | — |
| 2 | 1.500 | 24 | 2 (đề xuất) | 1 | 1 GB | 50 | Đổi màu tường/sàn, emote riêng của xóm |
| 3 | 5.000 | 40 | 4 (đề xuất) | 2 | 3 GB | 50 | Khu mới thứ 2, link đẹp `xom.app/<slug>` |
| 4 | 12.000 | 60 (đề xuất) | 6 (đề xuất) | không giới hạn (đề xuất) | 3 GB | 100 | Hiện ở "Xóm nổi bật" |

- "Ô đặt đồ" = số **đồ mua** đang đặt trên bản đồ cùng lúc. Đồ có sẵn từ mẫu và đồ đã cất vào kho không tính.
- Cấp không bao giờ giảm.

### 3.7 Sao xóm (đề xuất)

`spaceStars(placed)`:

| Trục | Cách tính |
|---|---|
| Tiện ích | Σ theo **function** (mỗi function tính một lần, lấy món điểm cao nhất). Kệ: +2 mỗi cấp nâng |
| Cảnh quan | Σ `scenery` của mọi đồ đặt, mỗi `itemKey` tính tối đa 3 bản |

| Sao | Tổng ≥ | Trục yếu hơn ≥ |
|---|---|---|
| 1 | — | — |
| 2 | 15 | 3 |
| 3 | 30 | 8 |
| 4 | 50 | 15 |
| 5 | 75 | 25 |

Xóm mới (bảng trắng, bảng ghi chú, lịch, tủ): tiện ích 10, cảnh quan 0 → 1 sao. 5 sao cần cả đồ chức năng (≥ 25 tiện ích: thêm kệ, radio, máy chiếu, bảng danh vọng) lẫn trang trí đa dạng.

### 3.8 Mua đồ

| Luật | Giá trị |
|---|---|
| Ai mua từ quỹ | Owner/Admin, món ≤ 500 Xu, mua thẳng |
| Món > 500 Xu | Phải qua bình chọn (§3.9), kể cả Owner |
| Quỹ chỉ tiêu cho | Đồ của xóm (`space_items`), nâng kệ, phí máy quay, công trình. Không rút ra ví cá nhân |
| Ví cá nhân chỉ tiêu cho | Đồ mặc (`user_items`), góp quỹ |
| Kiểm tra trước khi mua (`checkPurchase`) | món tồn tại và đang bán → cấp xóm ≥ `minSpaceLevel` → món `zoneOnly` phải đặt trong zone → còn ô đặt đồ → giới hạn `perSpace`/`perZone` → số bảng trắng theo cấp → đủ quỹ (bằng giá vẫn mua được) |
| Một transaction | Khoá ví quỹ `FOR UPDATE` → ghi ledger `purchase` → trừ số dư → tạo `space_items` → commit → phát `item.purchased` |
| Idempotency | Header `Idempotency-Key` (UUID client sinh mỗi lần bấm) → `purchase:{key}`; gửi lại cùng key trả kết quả cũ |
| Nâng kệ | Cấp 2: 300 Xu, cấp 3: 600 Xu (`shelfUpgradePrice`); ≤ 500 nên mua thẳng |
| Máy quay | 600 Xu + 50 Xu mỗi giờ bắt đầu (`recorderCharge`, làm tròn lên theo giờ, đề xuất). Phải có ≥ 50 Xu trong quỹ để bắt đầu; tự dừng khi không đủ cho giờ kế tiếp |

### 3.9 Bình chọn

| Luật | Giá trị |
|---|---|
| Ai mở | Owner/Admin/Member có tài khoản ≥ 3 ngày (đề xuất) |
| Danh sách được bỏ phiếu | Chốt lúc mở: owner, admin, member có tài khoản ≥ 3 ngày |
| Thông qua | Phiếu đồng ý ≥ `⌊eligible/2⌋ + 1` (quá nửa) |
| Thời hạn | 72 giờ (đề xuất) |
| Đóng sớm | Đủ phiếu đồng ý → `passed`; số còn lại không thể đủ → `rejected` |
| Hết hạn | `expired` |
| Khi thông qua | Mua ngay trong transaction; quỹ không đủ lúc đó → bình chọn giữ `passed`, Owner/Admin bấm "Mua" lại trong 7 ngày (đề xuất), quá hạn thì huỷ |
| Song song | Tối đa 3 bình chọn mở mỗi xóm (đề xuất); không giữ chỗ tiền trong quỹ |
| Bỏ phiếu | Một phiếu/người, đổi được trước khi đóng |

### 3.10 Hoàn tiền và điều chỉnh

| Trường hợp | Xử lý |
|---|---|
| Người dùng muốn trả đồ | Không bán lại, không hoàn (đề xuất). Đồ cất vào kho của xóm, đặt lại được |
| Lỗi hệ thống sau khi trừ tiền (transaction đã commit nhưng tác dụng phụ hỏng) | Dòng `refund` cùng số tiền, key `refund:{purchaseKey}` |
| Phát hiện gian lận | Dòng `adjustment` âm (ví user hoặc quỹ), có `note`; số dư có thể về 0 nhưng không âm |
| Máy quay dừng sớm | Chỉ tính các giờ đã bắt đầu |

Không bao giờ sửa/xoá dòng ledger; mọi điều chỉnh là dòng mới.

### 3.11 Chống gian (tổng hợp)

Trần ngày; giảm dần sau 3 giờ; giới hạn số lần theo lý do; idempotency mọi dòng; Turnstile khi đăng ký; tài khoản < 3 ngày trần thấp và không bỏ phiếu; Xu cá nhân không chuyển cho người khác; quỹ chỉ tiêu cho xóm; món > 500 Xu cần bình chọn; sổ quỹ công khai cho thành viên; cảm ơn cần cùng zone 5 phút gần nhất; khách (`guest`) không có ví và không tính vào tụ họp.

## 4. Vòng đời và máy trạng thái

### 4.1 Phiên tập trung (`rules/focus.ts`)

```
          start                         60' kể từ lần xác nhận gần nhất
  ──────────────► active ─────────────────────────────► checking
                   ▲  │ ▲                                   │   │
          answer   │  │ └──────────── answer (≤ 10') ───────┘   │ 10' không trả lời
                   │  │ disconnect                              ▼
                   │  ▼                               ended(check_missed, endedAt = lần xác nhận gần nhất)
           reconnect (≤ 2')  disconnected ── > 2' ──► ended(disconnected, endedAt = lúc mất kết nối*)
  stop ở mọi trạng thái ──► ended(stopped, endedAt = lúc bấm)
  bắt đầu phiên khác (tab/xóm khác) ──► ended(replaced)
  quá 12 giờ ──► ended(stopped, endedAt = bắt đầu + 12 giờ)
```

| Luật | Giá trị |
|---|---|
| Số phiên đồng thời | 1/user trên toàn hệ thống; bắt đầu phiên mới thì phiên cũ `replaced` |
| Hỏi thăm | 60 phút sau lần xác nhận gần nhất (bắt đầu phiên cũng là một lần xác nhận). Trả lời bằng phím, nút, hoặc thông báo đẩy |
| Không trả lời | 10 phút → kết thúc ở **lần xác nhận gần nhất**; phần trước giữ nguyên |
| Mất kết nối | Chờ 2 phút (đề xuất). Nối lại kịp: tiếp tục như chưa mất. Không kịp: kết thúc ở lúc mất kết nối (*nếu đang chờ trả lời hỏi thăm thì ở lần xác nhận gần nhất) |
| Bấm dừng | Coi là một lần xác nhận: tính tới lúc dừng, kể cả khi đang chờ trả lời |
| Tối đa | 12 giờ/phiên (đề xuất) |
| Presence | Trong phiên: `activity: focusing` (nếu user cho hiện). `away` không ảnh hưởng phiên |
| Sau khi kết thúc | World ghi `focus_sessions`, phát `focus.ended`; worker tính Xu (§3.2), cây (§4.8), chuỗi (§4.6), recap nháp nếu ≥ 60 phút |

### 4.2 Nhịp chung (`ZoneRhythm`)

| Luật | Giá trị |
|---|---|
| Ai bật | Thành viên (không phải guest) đang ở trong zone; mỗi zone tối đa 1 nhịp |
| Nhịp | `25_5` hoặc `50_10` |
| Server giữ | `rhythm:{zoneId}` = `{ rhythm, startedAt, startedBy }`; client tự tính pha bằng `rhythmPhaseAt` |
| Người vào zone | Thấy "Phòng đang theo nhịp 50/10, còn 23 phút", tự chọn **Nhập nhịp** |
| Nhập giữa chừng | Vào chu kỳ đang chạy; nếu chưa có phiên tập trung thì bắt đầu phiên với nhịp của zone, tính phút work từ lúc nhập |
| Rời zone | Rời nhịp; phiên tập trung vẫn chạy, chuyển về `free` (đề xuất) |
| Giờ nghỉ | Tự mở mic cho người đã nhập nếu bật cài đặt "Tự mở mic giờ nghỉ"; hết giờ nghỉ tự tắt lại |
| Ai dừng | Người bật; Owner/Admin; bất kỳ ai trong zone khi người bật đã rời zone |
| Tự dừng | Không còn ai nhập nhịp trong zone, hoặc sau 8 giờ (đề xuất) |

### 4.3 Khoá phòng và xin vào (`rules/zone.ts`)

**Khoá phòng** (`ZoneLock`, Redis, world ghi):

| Từ | Sự kiện | Tới | Ghi chú |
|---|---|---|---|
| mở | Người trong zone `open` gửi `zone:lock` | khoá | Phát `zone:locked` cho cả space (ổ khoá ở mọi mức zoom) |
| khoá | Người trong zone hoặc Owner/Admin gửi `zone:unlock` | mở | Mọi lời xin đang chờ → `cancelled` |
| khoá | Người cuối cùng rời zone (kể cả mất kết nối quá 2 phút) | mở | Tự động ≤ 2 s |
| khoá | Owner/Admin đổi zone sang `private` | mở | `private` thay thế khoá (zone `private`: hoãn, chưa làm giai đoạn này (chủ dự án chốt 23/10/2026, xem `_decisions.md`)) |

**Xin vào** (`Knock`):

| Từ | Sự kiện | Tới |
|---|---|---|
| — | Người ngoài bấm Xin vào (`canKnock` cho phép) | `pending` (gửi `zone:knocked` cho mọi người trong zone) |
| `pending` | Ai đó trong zone chấp nhận (người đầu tiên quyết định) | `accepted`; người xin có **60 giây** để bước vào (đề xuất, khớp `04-realtime.md` §8), một lần |
| `pending` | Ai đó từ chối | `declined` |
| `pending` | 60 giây không ai trả lời | `expired` (= từ chối) |
| `pending` | Người xin huỷ, đi xa khỏi cửa > 4 ô (khớp `04-realtime.md` §8), mất kết nối, hoặc phòng mở khoá/hết người | `cancelled` |

| Giới hạn | Giá trị |
|---|---|
| Một lời đang chờ | 1/user/zone |
| Sau `declined`/`expired` | Chờ 30 giây mới xin lại (đề xuất) |
| Tần suất | Tối đa 3 lần/zone/5 phút (đề xuất) |
| Vào thẳng | Owner/Admin (báo người trong phòng); chủ/khách mời sự kiện đang diễn ra ở zone |

### 4.4 Sự kiện (`Meetup`, `rules/meetup.ts`)

Trạng thái suy ra từ giờ, không lưu cột riêng (đề xuất `MeetupStatus`): `upcoming` → `live` (tới `startsAt`) → `ended` (tới `endsAt`); `cancelled` từ `upcoming` hoặc `live` khi chủ/Owner/Admin huỷ. Không có nháp (đề xuất).

| Luật | Giá trị |
|---|---|
| Thời lượng | 5 phút – 12 giờ (đề xuất) |
| Loại | `meeting` · `work` · `fun` · `other` |
| Hiển thị | `members` (mọi thành viên) · `invited` (chỉ người được mời) |
| Lặp lại | RRULE (ngày, tuần theo thứ, tháng); mỗi lần là một `occurrence` (ngày bắt đầu); tối đa 52 lần; sửa "lần này" tạo ngoại lệ, "cả chuỗi" sửa gốc |
| Giữ chỗ zone | Tuỳ chọn; hai sự kiện giữ cùng zone không được chồng giờ; zone hiện "Đang có lịch: <tên>" khi `live` |
| Nhắc | Job lúc `startsAt − 10 phút` cho người trả lời Tham gia/Có thể (và khách mời chưa trả lời), kèm nút "Đi tới" |
| Khi `live` | Biển trên bản đồ (thấy ở toàn cảnh); tuỳ chọn tự bật nhịp chung; tuỳ chọn tự mở ghi chú biên bản |
| Có mặt (`Attendance`) | Ở zone tổ chức ≥ min(10 phút, 50% thời lượng) trong giờ sự kiện (đề xuất); không giữ chỗ zone thì không tính có mặt |
| Đúng giờ | Trả lời Tham gia và lần vào zone đầu tiên trong [−10 phút, +5 phút] quanh `startsAt` (đề xuất) → +5 Xu |
| Chủ được thưởng | ≥ 5 người có mặt không tính chủ → +30 Xu, 2 lần/tuần |
| Sau khi `ended` | Danh sách có mặt, biên bản, file đính kèm (liên kết kệ của zone), recap nháp |
| Huỷ | Báo người đã trả lời; lần lặp đã qua không bị ảnh hưởng |
| Tên phòng | Sự kiện **không** đổi tên zone |

### 4.5 Tụ họp (`detectGatherings`)

| Bước | Luật |
|---|---|
| Đầu vào | `zone_visits` của thành viên (bỏ `guest`) trong cửa sổ xét; visit đang mở tính tới `now` |
| 1 | Gộp các visit của cùng một người cách nhau ≤ 2 phút (đề xuất; rớt mạng, ra lấy nước) |
| 2 | Quét theo thời gian từng zone, đếm số người **khác nhau** đang có mặt |
| 3 | Lấy các khúc có ≥ 3 người; nối hai khúc cách nhau ≤ 2 phút (đề xuất) |
| 4 | Khúc dài ≥ 30 phút là một tụ họp |
| 5 | Thành viên được tính: có mặt trong khúc đó tổng ≥ 30 phút (đề xuất) |
| Chốt | Worker chỉ chốt (ghi `gatherings`, thưởng) khi `ongoing = false` (đã kết thúc quá 2 phút). Ngày thưởng của mỗi thành viên = ngày lúc kết thúc theo múi giờ hiệu lực của chính thành viên đó (trần ngày và "3/ngày" đếm theo ngày của người nhận, không theo xóm) |
| Thưởng | +15 Xu mỗi thành viên được tính, 3 lần/ngày; `collab_contribution` xét trong cùng khúc |

Luân phiên (A, B ở suốt; C ra, D vào cùng lúc) vẫn là một tụ họp liên tục.

### 4.6 Chuỗi và phiếu nghỉ (`rules/streak.ts`)

| Luật | Giá trị |
|---|---|
| Ngày đạt | ≥ 25 phút tập trung được tính, hoặc có mặt ≥ 1 tụ họp (ngày theo múi giờ của user) |
| Ngày liên tiếp | `current + 1` |
| Lỡ đúng 1 ngày, còn phiếu | Tự dùng phiếu, `current + 1` (ngày lỡ không tính thêm) |
| Lỡ ≥ 2 ngày, hoặc hết phiếu | `current = 1`, giữ `best` |
| Phiếu nghỉ | 1/tuần, nạp thứ Hai 00:00 theo múi giờ của user, không cộng dồn (đề xuất) |
| Hiển thị | Còn sống nếu đạt hôm nay/hôm qua, hoặc lỡ đúng 1 ngày mà còn phiếu |
| Thưởng solo/ngày | ngày 2–7: 5 · 8–14: 10 · 15–21: 15 · ≥ 22: 20 (ngày 1: 0) |

### 4.7 Nhiệm vụ và công trình

| Luật | Giá trị |
|---|---|
| Phạm vi | `user` · `space` (đã bỏ `pair`, xem `_decisions.md` 23/10/2026) |
| Loại | `weekly` (mỗi tuần, thứ Hai → Chủ nhật; theo múi giờ của user nếu `scope = user`, của xóm nếu `scope = space`) · `build` (công trình) |
| Mục tiêu | `goal` jsonb: danh sách `{ metric, target }`; metric: `focus_minutes`, `gatherings` (có thể `minPeople`), `notes_edited`, `meetups_attended`, `thanks_given`, `coins` |
| Tiến độ | Worker cộng vào `quest_progress` từ `BusEvent` (mục `coins` của công trình: từ `build.contributed`); phát `quest:progressed` |
| Hoàn thành | Worker tự trao thưởng và đặt `completed_at` khi đủ mục tiêu; không có bước "nhận thưởng" thủ công |
| Thưởng | 50–300 Xu cho mỗi người tham gia, vào ví cá nhân; không tính trần ngày. Nhiệm vụ `space`: chỉ người **tham gia** nhận thưởng, tức người có đóng góp tiến độ > 0 trong kỳ của nhiệm vụ; người không tham gia không nhận gì. Worker ghi người tham gia vào `quest_participants` (06-data) |
| Công trình | Gắn với một `area` của mẫu. Bắt đầu cần bình chọn (Xu mục tiêu luôn > 500). Phần Xu: thành viên góp Xu cá nhân, Owner/Admin chuyển từ quỹ vào công trình (ledger `purchase` ref `build`). Đủ **mọi** mục → `area:unlocked`, ghi `space_areas`, world nạp lại va chạm, pháo hoa |
| Ví dụ công trình (đề xuất) | Sân thượng: 1.000 Xu + 20 giờ tập trung + 5 ghi chú chung + 3 tụ họp ≥ 4 người |
| Huỷ công trình | Owner/Admin huỷ: Xu đã góp trả về quỹ (`refund`) |
| Giới hạn | 1 công trình đang mở/xóm; số khu mở thêm theo cấp xóm (§3.6) |

### 4.8 Vườn (`treeOutcome`)

| Kết thúc phiên | Phút được tính | Cây |
|---|---|---|
| `stopped` | ≥ 25 | `grown` |
| `stopped` | < 25 | `wilted` (tự dừng sớm) |
| `check_missed` | bất kỳ | `wilted` |
| `disconnected`, `replaced` | ≥ 25 | `grown` |
| `disconnected`, `replaced` | < 25 | không có cây (không phạt) |

- Cây trồng ở vườn của space nơi phiên bắt đầu; `growing` trong lúc phiên chạy.
- Phiên ≥ 25 phút kế tiếp của cùng user ở cùng vườn "tưới lại" một cây `wilted` của họ thành `grown` thay vì trồng mới (đề xuất).
- Không có cây chết.

### 4.9 Tài liệu

| Luật | Giá trị |
|---|---|
| Loại | PDF, ảnh (png, jpg, gif, webp), docx/pptx/xlsx, txt/md, zip; kiểm đuôi + magic bytes |
| Kích thước | 25 MB/file; 1 GB/xóm (cấp ≥ 3: 3 GB), tính cả file xoá mềm chưa dọn |
| Tủ (`zone_id IS NULL`) | Mọi thành viên xem, tải lên; thư mục tự do + "Từ chat" |
| Kệ (`zone_id`) | Theo quyền vào zone; sức chứa cấp 1/2/3: 20 / 60 / không giới hạn; ghim 0/3/3; cấp 3 chiếu PDF |
| Tải lên | Presigned PUT 5 phút → `complete` → API kiểm kích thước thật → ghi `files` → `files:changed` |
| Tải xuống | URL GET ký 5 phút (đề xuất) sau khi kiểm quyền; `Content-Disposition: attachment` trừ PDF và ảnh; tên miền `files.xom.app` |
| Mở file | Ghi `file_opens (file_id, user_id)` lần đầu, không đếm trùng; người tải lên không tính |
| Xoá | Mềm (`deleted_at`) 30 ngày, Owner/Admin khôi phục được; job dọn R2 sau 30 ngày |
| Báo cáo | Owner/Admin ẩn ngay; 3 báo cáo từ 3 người → tự ẩn chờ xem (đề xuất) |
| Kệ bị cất/xoá | File trên kệ chuyển vào tủ, thư mục "Từ kệ <tên phòng>" (đề xuất) |

### 4.10 Chat

| Luật | Giá trị |
|---|---|
| Kênh | `space`, `zone`, `dm` (bỏ "người ở gần") |
| Kênh zone | Người nhận = người đang trong zone theo server; client không gửi `zoneId` |
| Lịch sử zone | Vào zone nhận 50 tin gần nhất trong 24 giờ; zone riêng tư chỉ người có quyền |
| Lịch sử space, DM | Lưu, cuộn ngược 50 tin/trang |
| Độ dài | 1–2.000 ký tự (đề xuất) |
| Tần suất | 5 tin/5 giây và 30 tin/phút mỗi user (đề xuất); vượt → `rate_limited` |
| Bong bóng | 4 giây, ẩn ở toàn cảnh |
| Sửa | Tin của mình trong 15 phút (đề xuất); xoá tin của mình bất kỳ lúc nào; Owner/Admin xoá tin người khác |
| DM | Theo cài đặt "Ai nhắn tin riêng được" (§6.1); người đã chặn không gửi được |
| File trong chat | Lưu vào tủ, thư mục "Từ chat"; DM: lưu riêng cho hai người, ngoài quota xóm (đề xuất) |

### 4.11 Presence

| Trạng thái | Khi nào |
|---|---|
| `online` | Có kết nối world |
| `away` | Không có thao tác (phím, chuột, chạm) trên tab Xóm > 10 phút. **Chỉ để hiển thị**, không ảnh hưởng phiên tập trung hay thưởng |
| `busy` | Tự đặt; tắt thông báo đẩy trừ nhắc sự kiện và DM của bạn bè (đề xuất) |
| `offline` | Không còn kết nối nào (sau 30 giây chờ nối lại, đề xuất) |
| `activity` | `focusing`, `in_meetup`, `sharing_screen`; ẩn nếu user tắt "Hiện đang tập trung" |

## 5. Kiểm duyệt, riêng tư, xoá tài khoản

| Mục | Luật |
|---|---|
| Mời ra (kick) | Rời xóm ngay; vào lại được bằng lời mời còn hạn. Ví, đồ mặc giữ nguyên |
| Chặn khỏi xóm (ban) | Không vào lại được tới khi gỡ chặn; xoá khỏi `zone_access` |
| Tắt mic | Người bị tắt tự bật lại được (không khoá cứng, đề xuất) |
| Báo cáo | Người, bài, bình luận, file, tin chat; vào hàng chờ của Owner/Admin xóm (nội dung trong xóm) hoặc quản trị hệ thống (bài công khai, hồ sơ) |
| Chặn người dùng | Hai chiều: không DM, không thấy bài của nhau, không theo dõi; vẫn thấy avatar nếu cùng xóm (không ẩn được vị trí trong không gian chung) |
| Riêng tư hiển thị | Ai thấy tôi online/đang ở xóm nào: mọi người · bạn bè · không ai; mặc định bạn bè (đề xuất). Áp ở server |
| Đo tập trung camera | Tự bật, chỉ lưu số giây, không lưu hình |
| Máy quay | Chỉ ghi khi mọi người trong zone đồng ý; người mới vào khi đang ghi phải đồng ý hoặc không vào được (đề xuất); lưu 30 ngày |
| Xoá tài khoản | Yêu cầu → 14 ngày chờ (đăng nhập lại là huỷ, đề xuất) → xoá cứng hồ sơ, bài, bình luận, DM, file đã tải lên, chuỗi, cây. Dòng ledger giữ lại nhưng `user_id` ẩn danh hoá (giữ sổ quỹ đúng). Nếu là Owner: phải chuyển chủ trước, hoặc xóm không còn thành viên nào khác thì xoá xóm |
| Tải dữ liệu của tôi | File JSON + file đã tải lên, sinh trong ≤ 24 giờ, link 7 ngày (đề xuất) |
| Khách (`guest`) | Không ví, không thưởng, không tính tụ họp; tài khoản khách tạm hết hạn sau 24 giờ không hoạt động (đề xuất) |

### 5.1 Chuyện trong xóm ở trong xóm

**Nguyên tắc (đã chốt 18/10/2026):** những gì diễn ra trong xóm (tụ họp, sự kiện, ai đang ở phòng nào, bài đăng trong xóm) chỉ thành viên xóm biết. Thứ ra ngoài phải do người dùng chủ động đưa ra. Không có gì tự lộ ra ngoài.

| Thông tin | Thành viên xóm | Bạn bè không cùng xóm | Người ngoài (kể cả người theo dõi xóm) |
|---|---|---|---|
| Ai đang ở phòng nào, tụ họp, sự kiện | Thấy (trên bản đồ và thẻ "Đang có người", F-SOC-11) | Không | Không |
| Tôi đang ở xóm nào | Thấy | "Đang ở <tên xóm>", không có phòng hay đi cùng ai; theo "Riêng tư hiển thị" | Theo "Riêng tư hiển thị" (mặc định: không) |
| Bài trong xóm `members` (mặc định, kể cả recap) | Thấy | Không | Không |

**Người xem của bài (`PostAudience`, cột `posts.audience`):**

| Bài | Giá trị được phép | Mặc định | Ai đọc được (ngoài tác giả) |
|---|---|---|---|
| Trong xóm (`space_id` có) | `members` · `public` | `members` | `members`: thành viên hiện tại của xóm. `public`: ai cũng đọc nếu xóm không `private`; xóm chuyển sang `private` thì bài `public` cũ coi như `members` |
| Cá nhân (`space_id` null) | `followers` · `friends` · `public` | `followers` | `followers`: người theo dõi tác giả. `friends`: theo dõi lẫn nhau. `public`: ai cũng đọc |

- Xóm `private` không đăng được bài `public` (api trả 422). Tác giả đổi `audience` được sau khi đăng.
- **Bản v1 chỉ làm trải nghiệm trong xóm:** giao diện chưa có nút chọn người xem; bài trong xóm luôn `members`. Các giá trị khác có sẵn trong schema để mở rộng sau (`01-product.md` §8).
- Server lọc theo luật này ở mọi chỗ đọc bài (luật `canReadPost` trong `packages/core/src/rules`, áp ở truy vấn của `packages/services/src/social`), client không tự lọc. Bình luận, cảm xúc theo quyền đọc của bài.

## 6. Cài đặt người dùng

Ba tầng (đã chốt). **Luật chọn tầng**: thứ gì phụ thuộc phần cứng hoặc mạng của máy đang dùng là cài đặt thiết bị; còn lại đi theo tài khoản (hoặc theo xóm nếu chỉ có nghĩa trong một xóm). Cài đặt server chỉ lưu phần khác mặc định; schema có `version` để thêm trường không phá dữ liệu cũ; trường lạ bị bỏ qua, trường thiếu lấy mặc định.

### 6.1 Cài đặt tài khoản (`UserSettings`, bảng `user_settings`)

Khoá và giá trị theo đúng contract `UserSettings` trong `packages/protocol/src/rest/users.ts`. Contract đổi thì sửa bảng này trong cùng PR.

| Nhóm | Khoá | Giá trị | Mặc định |
|---|---|---|---|
| Giao diện | `theme` | `system` · `light` · `dark` | `system` |
| | `locale` | `vi` · `en` | `vi` |
| | `timeZone` | tên múi giờ IANA (server kiểm tra) | `Asia/Ho_Chi_Minh`. "Ngày" và "tuần" của luật cá nhân tính theo múi giờ này (§6.5) |
| | `reducedMotion` | `system` · `on` · `off` | `system` (theo `prefers-reduced-motion` của trình duyệt) |
| Hiển thị trên bản đồ | `display.showChatBubbles` | bool | `true` |
| | `display.showNamesAtMidZoom` | bool | `true` |
| Riêng tư | `privacy.dmFrom` | `everyone` · `shared_spaces` · `following` · `nobody` | `shared_spaces` |
| | `privacy.presenceVisibleTo` | `everyone` · `shared_spaces` · `nobody` | `shared_spaces` |
| | `privacy.showFocusing` | bool | `true` |
| Tập trung | `focus.defaultRhythm` | `free` · `25_5` · `50_10` | `free` |
| | `focus.checkViaPush` | bool | `true` |
| | `focus.unmuteOnBreak` | bool | `false` |
| Thông báo | `notifications[kind][channel]` | bool; `kind` thuộc `NOTIFICATION_KINDS`, `channel` là `in_app` · `push` · `email` | bảng 6.4 |

Ngoài ra còn `version` (phiên bản schema, `USER_SETTINGS_VERSION`), `revision` (tăng mỗi lần lưu, là cột `user_settings.version` trong DB) và `updatedAt`.

**Chưa có trong contract**, thêm vào `UserSettings` khi làm tính năng tương ứng (S18 đã có chỗ cho chúng):

| Khoá đề xuất | Giá trị | Mặc định | Khi làm |
|---|---|---|---|
| `privacy.appearInRecaps` | bool | `true` | recap (F-SOC-05, F-ACC-06) |
| `focus.autoJoinZoneRhythm` | `ask` · `always` · `never` | `ask` | nhịp chung (F-FOC-03) |
| `display.showNamesAtMidZoom` dạng ba mức | `all` · `following` · `none` | `following` | cài đặt hiển thị (F-ACC-04), sau khi có theo dõi (F-SOC-02); hiện là bool |

### 6.2 Cài đặt trong xóm (`MemberSettings`, cột `space_members.settings`)

Khoá theo contract `packages/protocol/src/rest/users.ts` (khớp `05-api.md` §3). Contract đổi thì sửa bảng này trong cùng PR.

| Khoá | Giá trị | Mặc định |
|---|---|---|
| `muteSpace` | tắt mọi thông báo của xóm này (trừ xin vào khi mình đang trong phòng, nhắc sự kiện mình trả lời Tham gia) | `false` |
| `muteSpaceChat` | tắt thông báo kênh xóm | `false` |
| `pinned` | ghim xóm lên đầu danh sách (tối đa 5) | `false` |

Kèm `version`, `revision` (chống ghi đè, 409), `updatedAt` như `UserSettings`.

### 6.3 Cài đặt thiết bị (`DeviceSettings`, localStorage, không gửi server)

Khoá theo contract (`DeviceSettings`, `DEFAULT_DEVICE_SETTINGS`).

| Khoá | Giá trị | Mặc định |
|---|---|---|
| `cameraDeviceId`, `micDeviceId`, `speakerDeviceId` | id thiết bị hoặc null | null (mặc định hệ thống) |
| `mirrorSelf` | bool | `true` |
| `backgroundBlur` | `off` · `light` · `strong` | `off` |
| `videoSend` | `auto` · `saver` · `standard` · `high` | `auto` |
| `videoReceive` | `auto` · `data_saver` · `audio_only` | `auto` |
| `screenShareMode` | `text` · `video` | `text` |
| `volume` | 0–100 | 80 |
| `lastZoomLevel` | `near` · `mid` · `far` | `near` |
| `panels` | `sidebarOpen`, `sidebarTab` lần cuối | mặc định của giao diện |

Chưa có trong contract, thêm khi làm tính năng tương ứng:

| Khoá | Giá trị | Mặc định | Thêm khi làm |
|---|---|---|---|
| `micOnJoin`, `camOnJoin` | bool | `true`, `false` | màn kiểm tra thiết bị (S9) |
| `skipPrejoin` | bool | `false` | màn kiểm tra thiết bị (S9) |
| `noiseSuppression` | bool | `true` | màn kiểm tra thiết bị (S9) |
| nền ảnh (`image:<key>` bên cạnh `backgroundBlur`) | | | nền ảo bằng ảnh |
| âm lượng riêng cho radio và hiệu ứng (40, 60) | 0–100 | | radio, hiệu ứng âm thanh |

### 6.4 Ma trận thông báo mặc định (`notify[type][channel]`)

| Loại | Trong app | Đẩy | Email |
|---|---|---|---|
| Nhắc sự kiện (10 phút) | ✅ | ✅ | ❌ |
| Hỏi thăm phiên tập trung | ✅ | ✅ (theo `focus.checkViaPush`) | ❌ |
| Có người xin vào phòng mình đang ở | ✅ | ✅ | ❌ |
| Tin nhắn riêng | ✅ | ✅ | ❌ |
| Nhắc tên (@) trong chat | ✅ | ✅ | ❌ |
| Lời mời vào xóm | ✅ | ✅ | ✅ |
| Theo dõi mới, bình luận, cảm xúc | ✅ | ❌ | ❌ |
| Bình chọn mới, kết quả bình chọn | ✅ | ❌ | ❌ |
| Lên cấp xóm, mở khu | ✅ | ❌ | ❌ |
| Chuỗi sắp đứt (20:00 giờ của user nếu hôm nay chưa đạt) | ✅ | ✅ | ❌ |
| Tóm tắt tuần của xóm | ❌ | ❌ | ✅ |

`busy`: chỉ còn nhắc sự kiện và DM của bạn bè ở kênh đẩy. `MemberSettings.muteSpace` thắng cài đặt tài khoản cho thông báo thuộc xóm đó.

### 6.5 Múi giờ của "ngày" và "tuần" (chủ dự án chốt 23/10/2026)

| Mục | Quy tắc |
|---|---|
| Luật cá nhân | Trần Xu/ngày, giới hạn "lần/ngày", chuỗi, phiếu nghỉ, biểu giá phút tập trung (§3.2), thưởng tụ họp và nhiệm vụ `user`: theo múi giờ hiệu lực của chính user |
| Luật của cả xóm | Nhiệm vụ `space`, công trình, thống kê xóm: theo `spaces.timezone` |
| Đổi múi giờ của user | User tự đổi trong cài đặt, không tự đổi theo thiết bị. Tối đa 1 lần mỗi ngày (vượt → 409 `quota_exceeded`). Múi giờ mới có hiệu lực từ 00:00 kế tiếp theo múi giờ đang hiệu lực (đề xuất cách lưu: giá trị đã chọn và giá trị hiệu lực, worker/server chuyển lúc đến hạn) |
| Banner | Khi múi giờ của thiết bị khác múi giờ trong cài đặt, web hiện banner gợi ý đổi; user tự quyết, có thể tắt |
| Múi giờ của xóm | Cột `spaces.timezone`, mặc định là múi giờ hiệu lực của người tạo lúc tạo. Owner đổi được; cùng giới hạn 1 lần/ngày và hiệu lực từ 00:00 kế tiếp |
| Giờ mùa hè | "Ngày" có thể dài 23 hoặc 25 giờ; mọi phép tính ngày dùng thư viện múi giờ, không cộng offset cố định |

## 7. Catalog đồ vật (`packages/core/src/catalog/items.ts`)

Agent DB seed bảng `items` từ file này. Đồ mặc (`wearable`) ở `catalog/wearables.ts`.
Kích thước theo ô (32 px). "Giới hạn": `perSpace` / `perZone`. Giá đồ trang trí và chức năng theo `_decisions.md`; giá bảng trắng, bảng ghi chú, điểm tiện ích/cảnh quan, kích thước, giới hạn: đề xuất.

| itemKey | Tên | function | Giá (Xu) | Ô | Đặt | Cấp xóm ≥ | Tiện ích | Cảnh quan | Có sẵn | Giới hạn | Ưu tiên |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `whiteboard` | Bảng trắng | `whiteboard` | 100 | 2×1 | tường | 1 | 3 | 0 | ✅ | theo cấp xóm (1/2/4/6) | P0 |
| `note_board` | Bảng ghi chú | `note_board` | 60 | 1×1 | tường | 1 | 2 | 0 | ✅ | 2/zone | P0 |
| `cabinet` | Tủ tài liệu | `cabinet` | không bán | 2×1 | sàn | 1 | 3 | 0 | ✅ (không xoá) | 1/space | P0 |
| `calendar` | Tấm lịch | `calendar` | không bán | 1×1 | tường | 1 | 2 | 0 | ✅ (không xoá) | 1/space | P1 |
| `shelf` | Kệ tài liệu | `shelf` | 150 (+300, +600) | 2×1 | sàn, trong zone | 1 | 4 (+2/cấp) | 1 | | 1/zone | P0 |
| `radio` | Radio lofi | `radio` | 120 | 1×1 | sàn | 1 | 4 | 1 | | 1/zone | P1 |
| `fame_board` | Bảng danh vọng | `fame_board` | 250 | 2×1 | tường | 1 | 3 | 2 | | 1/space | P1 |
| `projector` | Máy chiếu | `projector` | 300 | 3×1 | tường, trong zone | 1 | 6 | 0 | | 1/zone | P1 |
| `mascot_cat` | Mèo xóm | `mascot` | 400 | 1×1 | sàn (đi qua được) | 1 | 0 | 6 | | 1/space | P2 |
| `recorder` | Máy quay | `recorder` | 600 + 50/giờ | 1×1 | sàn, trong zone | 2 | 6 | 0 | | 1/space | P2 |
| `potted_plant` | Chậu cây | — | 30 | 1×1 | sàn | 1 | 0 | 2 | | | P0 |
| `wall_clock` | Đồng hồ treo tường | — | 40 | 1×1 | tường | 1 | 0 | 2 | | | P0 |
| `rug` | Thảm | — | 40 | 2×2 | sàn (đi qua được) | 1 | 0 | 2 | | | P0 |
| `painting` | Tranh | — | 50 | 1×1 | tường | 1 | 0 | 3 | | | P0 |
| `bench` | Ghế dài | — | 50 | 2×1 | sàn | 1 | 0 | 2 | | | P0 |
| `floor_lamp` | Đèn cây | — | 60 | 1×1 | sàn | 1 | 0 | 3 | | | P0 |
| `big_plant` | Cây lớn | — | 70 | 1×1 | sàn | 1 | 0 | 4 | | | P0 |
| `sofa` | Sofa | — | 80 | 2×1 | sàn | 1 | 0 | 4 | | | P0 |

- Khu mới (1.000–2.000 Xu) **không** phải món trong catalog: giá và mục tiêu nằm trong mẫu xóm (công trình, §4.7).
- Đổi màu tường/sàn (cấp 2) là đặc quyền cấp xóm, không phải món.
- `itemKey` ổn định mãi mãi; bỏ món thì đặt `retired: true`, không xoá dòng.

## 8. Ánh xạ hàm thuần

| Luật | Hàm/hằng (`packages/core/src`) |
|---|---|
| Ngày, tuần theo múi giờ | `rules/time.ts`: `dayIndex(t, tz)`, `dayKey(t, tz)`, `weekIndex(t, tz)`, `splitByDay(from, to, tz)` (dùng `Intl`, đúng cả ngày chuyển giờ mùa hè) |
| Bảng thưởng, trần, chia quỹ | `rules/economy.ts`: `REWARD_RULES`, `focusReward`, `focusXuForDayMinutes`, `fundShare`, `splitReward`, `applyDailyCap`, `withinCountLimit`, `isNewAccount`, `rewardIdempotencyKey` |
| Cấp, sao | `rules/progression.ts`: `userLevel`, `xpForLevel`, `SPACE_LEVELS`, `spaceLevel`, `contributedToNextLevel`, `spaceStars` |
| Mua, bình chọn | `rules/purchase.ts`: `requiresVote`, `votesNeeded`, `voteOutcome`, `checkPurchase`, `shelfUpgradePrice`, `SHELF_CAPACITY`, `recorderCharge` |
| Phiên tập trung, nhịp, vườn | `rules/focus.ts`: `startFocus`, `focusApply`, `focusAdvance`, `focusNextDeadline`, `rhythmPhaseAt`, `workMsBetween`, `focusMinutesByDay`, `treeOutcome`, `zoneRhythmShouldStop` |
| Chuỗi | `rules/streak.ts`: `dayQualifies`, `applyStreakDay`, `displayedStreak`, `streakReward` |
| Người tham gia nhiệm vụ xóm | `rules/quest.ts`: `questParticipants` |
| Tụ họp | `rules/gathering.ts`: `detectGatherings`, `GATHERING_DEFAULTS` |
| Vào zone, khoá, xin vào | `rules/zone.ts`: `decideZoneEntry`, `knockStatus`, `canKnock`, `KNOCK_TTL_MS`, `lockSurvives` |
| Sự kiện | `rules/meetup.ts`: `meetupStatus`, `reminderAt`, `validDuration`, `overlaps`, `isAttendee`, `isOnTime` |
| Quyền | `rules/permissions.ts`: `can`, `PERMISSION_ACTIONS`, `outranks` |
| Backoff | `rules/backoff.ts`: `fullJitterDelay(attempt, {baseMs, capMs, random?})` (nối lại WebSocket, giao lại event của EventBus) |
| Giới hạn | `rules/limits.ts`: `CHAT`, `FILES`, `MEETUP`, `INVITE`, `PRESENCE_AWAY_AFTER_MS`, `chatAllowed` |

## Lịch sử thay đổi

| Phiên bản | Ngày | Thay đổi |
|---|---|---|
| 0.1 | 17/10/2026 | Bản đầu |
| 0.2 | 18/10/2026 | Thêm §5.1: chuyện trong xóm ở trong xóm, người xem của bài (`PostAudience`) |
| 0.3 | 20/10/2026 | §4.3 hạn vé đi qua 60 giây; §6.2–6.3 khoá `MemberSettings`, `DeviceSettings` theo contract; §4.3 tự huỷ lượt xin vào khi đi xa > 4 ô (chủ dự án duyệt, xem `_decisions.md`) |
| 0.4 | 22/10/2026 | Bảng quyền: mặc định lời mời 100 lượt, hạn 7 ngày (chủ dự án duyệt, xem `_decisions.md`) |
| 0.6 | 23/10/2026 | Thêm §2.3 `joinPolicy`, `maxMembers`; hoãn zone `private` và `zone_access` (chủ dự án duyệt, xem `_decisions.md`) |
| 0.5 | 23/10/2026 | "Ngày"/"tuần" theo múi giờ của user và của xóm (§1, §6.5); bỏ chuỗi đôi và nhiệm vụ cặp; thưởng nhiệm vụ xóm chia cho người tham gia (chủ dự án duyệt, xem `_decisions.md`) |
