# 11 · Màn hình và luồng

> Danh sách màn hình, bố cục, trạng thái và luồng người dùng của Xóm. Component và token ở [`10-ui.md`](10-ui.md); bản xem trước ở [`design/ui-preview.html`](../design/ui-preview.html).
> Mã tính năng `F-…` theo [`01-product.md`](01-product.md). Khoá cài đặt và mặc định theo [`02-domain.md`](02-domain.md) §6.
> Trong xóm dùng `/s/:spaceId` (slug chỉ có từ cấp xóm 3; xóm có slug thì `xom.app/<slug>` chuyển hướng về `/s/:spaceId`, xem `_decisions.md`).
> Đường dẫn (route) là đề xuất, theo PRD v1 và đổi tên theo glossary (ví dụ "phòng chờ" → **kiểm tra thiết bị**).

## 1. Bản đồ màn hình

| # | Màn hình | Route (đề xuất) | Ai vào | Tính năng | Mobile web |
|---|---|---|---|---|---|
| S1 | Giới thiệu | `/` | Ai cũng vào | F-ACC-02, F-SOC-08 | Đầy đủ |
| S2 | Đăng nhập / đăng ký | `/login`, `/signup` | Khách | F-ACC-01 | Đầy đủ |
| S3 | Bắt đầu (tạo nhân vật + hồ sơ ngắn) | `/onboarding` | User mới | F-WLD-17, F-SOC-01 | Đầy đủ |
| S4 | Bảng tin | `/home` | User | F-SOC-02, F-SOC-03, F-SOC-04, F-CAL-03 | Đầy đủ |
| S5 | Hồ sơ | `/u/:handle` | Ai cũng xem (theo riêng tư) | F-SOC-01, F-SOC-02, F-GAM-04 | Đầy đủ |
| S6 | Khám phá xóm | `/spaces` | User | F-SOC-07, F-SOC-08, F-SOC-02 | Đầy đủ |
| S7 | Tạo xóm (chọn mẫu) | `/spaces/new` | User | F-ADM-01 | Đầy đủ |
| S8 | Lời mời | `/invite/:code` | Ai có link | F-ADM-03 | Đầy đủ |
| S9 | Kiểm tra thiết bị | `/s/:spaceId/prejoin` | Thành viên, khách được mời | F-MED-03, F-MED-04, F-ACC-09 | Đầy đủ |
| S10 | **Trong xóm** | `/s/:spaceId` | Thành viên, khách | F-WLD-*, F-MED-*, F-CHT-*, F-FIL-*, F-FOC-*, F-ECO-*, F-GAM-* | Rút gọn (§4) |
| S11 | Bảng trắng / ghi chú (lớp phủ) | `/s/:spaceId?board=:id` | Người trong phòng có đồ vật | F-COL-01, F-COL-02, F-COL-03 | Chỉ xem |
| S12 | Sự kiện (xem) | panel trong xóm + `/s/:spaceId/meetups/:meetupId` | Thành viên | F-CAL-01, F-CAL-03, F-CAL-05, F-CAL-06 | Đầy đủ |
| S13 | Tạo / sửa sự kiện | dialog trong xóm | Thành viên (tuỳ quyền) | F-CAL-01, F-CAL-02, F-CAL-05, F-CAL-08 | Đầy đủ |
| S14 | Quản lý xóm | `/s/:spaceId/admin` | Chủ xóm, quản lý | F-ADM-02…08, F-WLD-06 | Xem + thao tác đơn giản |
| S15 | Trình chỉnh map (P1) | `/s/:spaceId/edit` | Chủ xóm, quản lý | F-WLD-14 | Không |
| S16 | Tóm tắt | `/recaps/:sourceKind/:sourceId` (chưa đăng: ô soạn từ nháp; đã đăng: bài recap) | Người tham gia; công khai khi đã đăng | F-SOC-05, F-SOC-06, F-COL-04 | Đầy đủ |
| S17 | Thông báo | `/notifications` | User | F-NTF-01, F-NTF-02 | Đầy đủ |
| S18 | Cài đặt | `/settings/*` | User | F-ACC-03…11 | Đầy đủ |
| S19 | Diện mạo (đồ của tôi) | `/me/look` | User | F-WLD-17, F-ECO-07 | Đầy đủ |
| S20 | Lỗi và trạng thái hệ thống | `not-found`, lỗi | | | Đầy đủ |

Khung chung các trang ngoài xóm (S4–S8, S12, S14, S16–S19): thanh nổi trên cùng (logo Xóm · Bảng tin · Khám phá · ô tìm nhanh ⌘K · thông báo · ảnh đại diện), nội dung tối đa 1120 px, nền `bg`, thẻ trong khay. Bên trái bảng tin có danh sách **xóm của tôi** (ghim lên đầu theo cài đặt trong xóm).

## 2. Màn hình chi tiết

### S1 · Giới thiệu

- **Mục đích**: hiểu Xóm trong 10 giây, vào thử không cần tài khoản.
- **Thành phần**: thanh nổi; tiêu đề lớn ("Một góc chung cho cả nhóm" (đề xuất)) + đoạn dẫn serif; nút "Thử ngay với tư cách khách" (accent) + "Tạo xóm" (secondary); ảnh động bản đồ thật với nhân vật đi lại; 3 thẻ trong khay: lại gần là nói chuyện · cùng làm trên bảng trắng · cùng xây xóm bằng Xu; danh sách xóm công khai đang đông (thẻ: ảnh bản đồ thu nhỏ, tên, số người online).
- **Trạng thái**: không có xóm công khai nào đang đông → ẩn mục, không hiện trống.

### S2 · Đăng nhập / đăng ký

- Thẻ giữa màn hình rộng 400: "Tiếp tục với Google" (secondary), ngăn "hoặc", ô email + "Gửi link đăng nhập" (primary). Turnstile chạy ẩn khi đăng ký.
- **Trạng thái**: đã gửi link ("Mở email để đăng nhập. Không thấy? Gửi lại sau 60 giây"); lỗi email; Turnstile thất bại ("Không xác minh được, thử lại").
- **Mở link trong email** (`/auth/verify?token=`): trang không tự gửi token. Người dùng bấm "Đăng nhập vào Xóm" thì web mới gọi `POST /auth/email/verify`. Lý do: trình quét thư của email doanh nghiệp hay mở link trước, tự gửi thì link bị dùng mất.
- **Sau khi vào**: toast hiện email vừa đăng nhập ("Đã đăng nhập: lan@ex.vn · Không phải bạn? Đăng xuất"). Đây là lớp phòng login CSRF (kẻ xấu gửi link của chính họ để nạn nhân vào nhầm tài khoản). Không gắn link với trình duyệt đã xin, vì xin trên máy tính rồi mở mail trên điện thoại là cách dùng phổ biến.

### S3 · Bắt đầu (onboarding)

Ba bước, có thanh tiến độ, bỏ qua được bước 3:

| Bước | Nội dung |
|---|---|
| 1. Tên | Tên hiển thị, tên người dùng (`@an`, kiểm tra trùng ngay khi gõ) |
| 2. Nhân vật | Xem trước nhân vật lớn ở giữa, xoay 4 hướng; bên phải tab theo lớp (da, mắt, tóc, áo, quần, giày, phụ kiện), mỗi lớp là lưới ô chọn; nút "Ngẫu nhiên" |
| 3. Ảnh đại diện | Tải ảnh hoặc dùng chân dung nhân vật |

Kết thúc: nếu đến từ lời mời → đi thẳng **kiểm tra thiết bị** của xóm đó; nếu không → bảng tin với thẻ "Tạo xóm đầu tiên" / "Khám phá xóm".

### S4 · Bảng tin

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

- **Thành phần**: ô soạn bài (chữ + ảnh); bài đăng `text` và `recap`; thanh "Có n bài mới" (không tự chèn đẩy nội dung); cột phải: bạn bè đang online và đang ở xóm nào (bấm → vào xóm đó), sự kiện sắp tới có trả lời nhanh.
- **Trạng thái**: trống ("Theo dõi bạn bè hoặc một xóm để thấy bài ở đây" + "Khám phá xóm"); đang tải: 3 skeleton thẻ; lỗi: thẻ lỗi + "Thử lại"; hết bài: "Bạn đã xem hết".
- **Responsive**: < 1024 ẩn cột phải (thành mục ngang trên đầu); < 768 cột trái thành ngăn kéo.

### S5 · Hồ sơ

Ảnh 96, tên, `@handle`, giới thiệu, cấp + thanh XP, chuỗi (ngọn lửa + số ngày), nút "Theo dõi" / "Nhắn tin"; dòng trạng thái "Đang ở Nhóm CTDL · Phòng họp A" (theo cài đặt riêng tư). Tab: Bài đăng · Xóm · Đồ đã có. Chân dung nhân vật hiện cạnh ảnh. **Không** hiện tổng giờ tập trung xếp hạng.

### S6 · Khám phá xóm

Ô tìm + lọc (mẫu xóm, đông người, có sự kiện tuần này); lưới thẻ xóm: ảnh bản đồ thu nhỏ, tên, mô tả, số thành viên, số đang online, sao xóm, cấp xóm, nút "Theo dõi" và "Vào xem" (vào như khách nếu xóm công khai). Trống khi tìm: "Không có xóm nào khớp. Thử từ khác hoặc tạo xóm mới".

### S7 · Tạo xóm

| Bước | Nội dung |
|---|---|
| 1. Chọn mẫu xóm | 4 thẻ lớn có ảnh bản đồ: Văn phòng nhóm · Nhà CLB · Dãy lớp · Nhà chung (theo `12-world.md` §8), mỗi thẻ ghi "hợp với" và danh sách phòng |
| 2. Thông tin | Tên xóm, mô tả, chế độ hiển thị (công khai / không liệt kê / riêng tư) |
| 3. Mời | Link mời (sao chép), mời theo `@handle`, bỏ qua được |

Xong → kiểm tra thiết bị → vào xóm, toast "Xóm đã sẵn sàng. Đi tới tủ tài liệu ở sảnh để bắt đầu chia sẻ".

### S8 · Lời mời

Thẻ: tên xóm, ảnh bản đồ, người mời, số thành viên, "Vào xóm". Chưa đăng nhập → đăng ký rồi quay lại. Link hết hạn: "Lời mời đã hết hạn. Nhờ người mời gửi link mới".

### S9 · Kiểm tra thiết bị

```
┌──────────────────────────────────────────────────────────────┐
│  ← Nhóm CTDL                                                 │
│  ┌───────────────────────────┐   Sẵn sàng vào Nhóm CTDL?     │
│  │                           │   (ả)(ả)(ả) +2 đang trong xóm │
│  │      xem trước camera     │                               │
│  │        (16:10)            │   Camera   [FaceTime HD    ▾] │
│  │  ▁▃▅ mic                  │   Micro    [MacBook Air    ▾] │
│  └───────────────────────────┘   Loa      [Mặc định ▾][Thử] │
│   [🎤]  [📷]  [Làm mờ nền ◐]    Làm mờ nền       ( ●)        │
│                                  Chỉ trên thiết bị này       │
│                                                              │
│                                  [      Vào xóm       ]      │
│                                  Vào mà không bật camera     │
└──────────────────────────────────────────────────────────────┘
```

- **Thành phần**: xem trước camera (lật hình mình), vạch âm lượng mic, chọn camera/mic/loa, nút thử loa, làm mờ nền / ảnh nền (C4), ai đang trong xóm, nút "Vào xóm".
- **Trạng thái**: chưa cấp quyền ("Xóm cần quyền dùng camera và micro" + hướng dẫn theo trình duyệt); bị chặn quyền; không có thiết bị (vào chỉ chat/nghe được); máy yếu (làm mờ nền tắt, ghi "Máy này chưa đủ mạnh cho làm mờ nền"); camera đang bị ứng dụng khác dùng.
- Mọi lựa chọn ở đây là **cài đặt thiết bị**, nhãn "Chỉ trên thiết bị này". Lần sau vào cùng máy: nhớ lựa chọn, có thể bỏ qua màn này (tuỳ chọn "Lần sau vào thẳng").
- **Mục tiêu**: từ bấm link tới đứng trong xóm < 30 giây (luồng L1).

### S10 · Trong xóm

Bản đồ Phaser phủ toàn màn hình; HUD là các thẻ nổi cách mép 16 px. Mặc định (desktop 1280×800, đóng hết panel):

```
┌──────────────────────────────────────────────────────────────────────────────┐
│┌Nhóm CTDL ▾ ★★★ · Cấp 2┐   ┌(v)┐┌(v)┐┌(v)┐┌+2┐            ┌🪙 1.240┐ 🔔 (ả)│
││Quỹ xóm 3.420 Xu       │   └───┘└───┘└───┘└──┘            └────────┘       │
│└───────────────────────┘                                                    │
│┌Phòng họp A · Trò chuyện┐                                                   │
││5 người · 🔒 Khoá phòng  │                                                   │
││◔ Tập trung 18:24 · 25/5 │          (bản đồ, nhân vật mình ở giữa)           │
│└────────────────────────┘                                                   │
│                                                                              │
│┌ bản đồ nhỏ ─┐                                                               │
││  ▪ ·  ▫     │                                                               │
││ [−][+][⤢]   │  ┌🎤 📷 🖥 😀 │ ◔ Bắt đầu tập trung │ 💬 👥 🗄 📅 🛒 ⋯┐          │
│└─────────────┘  └──────────────────────────────────────────────────┘          │
└──────────────────────────────────────────────────────────────────────────────┘
```

Khi mở một panel (ví dụ chat), panel là thẻ nổi bên phải rộng 360, cao từ dưới thanh trên tới trên dock; dải video và camera game dịch sang trái để nhân vật mình không bị che.

| Vùng | Vị trí | Nội dung | Ghi chú |
|---|---|---|---|
| Thẻ xóm | Trên trái | Tên xóm (menu: mời, cài đặt trong xóm này, quản lý xóm, rời xóm), sao xóm, cấp xóm, quỹ xóm | Bấm quỹ → panel quỹ xóm |
| Chip phòng | Dưới thẻ xóm | Tên phòng, chế độ, số người, khoá phòng, nhịp chung, "Đang có lịch: …" | Ngoài phòng: "Sảnh · nói chuyện khi lại gần" |
| Dải video | Trên giữa | Ô video 160×100 của người đang nối (lại gần hoặc cùng phòng), tối đa 6 ô + "+n"; nút "Xem lưới" | Mình luôn là ô đầu (nhỏ hơn, có thể ẩn) |
| Ví và thông báo | Trên phải | Chip ví Xu, chuông, ảnh đại diện (menu: hồ sơ, diện mạo, trạng thái, cài đặt, đăng xuất) | "+5 Xu" bay ra từ chip ví |
| Bản đồ nhỏ | Dưới trái | Khung nhìn, chấm mình/bạn/phòng đang họp, − + "Xem toàn cảnh" | Ẩn được |
| Dock | Dưới giữa | Mic, camera, chia sẻ màn hình, biểu cảm · tập trung · chat, người, tủ tài liệu, lịch, cửa hàng, "Thêm" (quỹ xóm, chỉnh đồ vật, cài đặt thiết bị) | Badge tin chưa đọc trên icon chat |
| Panel phải | Phải | Một trong: Chat · Người · Tủ tài liệu · Kệ tài liệu · Lịch · Cửa hàng · Quỹ xóm · Ví | Bước vào phòng có kệ: kệ tự mở (thu gọn) |
| Lớp phủ | Toàn màn hình | Bảng trắng, ghi chú, xem lưới video, chia sẻ màn hình phóng to | Dải video thu thành cột góc phải |

**Theo mức zoom** (`12-world.md` §3.1): gần: đủ HUD; vừa: dải video giữ nguyên, ô video trên bản đồ thành chấm đang nói; toàn cảnh: HUD giữ nguyên, bản đồ hiện nhãn phòng "🎥 4", ổ khoá, biển sự kiện; nút "Về chỗ tôi" thay cho "Xem toàn cảnh".

**Panel và tính năng trong xóm:**

| Panel / tính năng | Nội dung chính | Trạng thái đặc biệt |
|---|---|---|
| **Chat** (F-CHT-01…06) | Chọn kênh: Phòng · Cả xóm · Tin riêng. Danh sách tin, ô soạn (Enter gửi, Shift+Enter xuống dòng), đính tệp (lưu vào tủ tài liệu, thư mục "Từ chat") | Ngoài phòng: kênh Phòng tắt. Vào phòng: hiện 50 tin gần nhất trong 24 giờ, ngăn "Tin trước khi bạn vào". Phòng yên lặng: ô soạn ghi "Phòng yên lặng: chỉ chat" |
| **Người** (F-WLD-15, F-ECO-08, F-MED-12, F-ADM-05) | Nhóm theo nơi đang ở: Phòng họp A (5), Sảnh (3), Không trong xóm. Mỗi dòng: ảnh, tên, trạng thái, vai trò, hành động (Đi tới, Nhắn tin, Cảm ơn, Theo dõi; quản lý: Tắt mic, Mời ra) | Tìm theo tên. Khách có nhãn "Khách" |
| **Tủ tài liệu** (F-FIL-01, F-FIL-04) | Thư mục (Từ chat, …), danh sách tài liệu, tìm theo tên, "Tải lên", dung lượng "320 MB / 1 GB" | Kéo thả tệp vào panel. Quá cỡ: "Tệp lớn hơn 25 MB" |
| **Kệ tài liệu** (F-FIL-02, F-FIL-03) | "Kệ Phòng Giải tích · 12 tài liệu", cấp kệ, ghim (cấp 2), "Chiếu lên máy chiếu" (cấp 3), "Nâng cấp kệ" (quản lý) | Phòng chưa có kệ: "Phòng này chưa có kệ. Mua kệ bằng quỹ xóm (150 Xu)" (chỉ quản lý thấy nút) |
| **Lịch** (F-CAL-01, F-CAL-07) | Tuần này dạng danh sách theo ngày; "Tạo sự kiện"; link `.ics` | Trống: "Chưa có sự kiện nào tuần này" |
| **Phiên tập trung + nhịp chung** (F-FOC-01…04) | Nút dock "Bắt đầu tập trung" → chọn nhịp (Tự do · 25/5 · 50/10). Trong phòng có nhịp chung: chip "Phòng đang theo nhịp 50/10, còn 23 phút" + "Nhập nhịp" | Hỏi thăm ~60 phút: thẻ nhỏ "Vẫn đang tập trung chứ?" + "Vẫn đang". Kết thúc: "Phiên 1 giờ 15 phút · +15 Xu · một cây mới trong vườn" |
| **Ví** (F-ECO-01, F-ECO-02) | Số dư, cấp + XP, 10 dòng sổ gần nhất, "Góp vào quỹ xóm" | |
| **Cửa hàng** (F-ECO-04, F-ECO-07) | Tab: Đồ trong xóm (mua bằng quỹ) · Đồ mặc (mua bằng ví). Lọc: có công dụng / trang trí. Thẻ món: hình, tên, công dụng, giá | Không đủ Xu: nút tắt + "Thiếu 120 Xu". Món > 500 Xu từ quỹ: "Mở bình chọn" |
| **Quỹ xóm** (F-ECO-03, F-ECO-05, F-ECO-06, F-GAM-01, F-GAM-03) | Số dư, cấp xóm + tiến độ tới cấp sau, **sổ quỹ** (ai góp, ai mua gì, công khai cho thành viên), bình chọn đang mở, công trình đang góp | |
| **Chỉnh đồ vật** (F-ECO-04, F-ECO-09) | Chế độ chỉnh: lưới ô hiện mờ, kéo đồ vật, xoay, cất vào kho; ô đặt hợp lệ xanh, không hợp lệ đỏ; "Xong" | Chỉ người có quyền. Thanh trên: "Đang chỉnh đồ vật · 14/24 ô đặt đồ" |
| **Xin vào** (người ngoài, F-WLD-08) | Đi tới cửa phòng khoá: thẻ "Phòng họp A đang khoá" + "Xin vào"; chờ: vạch đếm 60 giây + "Huỷ"; bị từ chối / hết giờ: "Chưa ai mở cửa. Thử lại sau hoặc nhắn tin" | |
| **Xin vào** (người trong phòng, F-WLD-08) | Thẻ nổi trên giữa: "An muốn vào Phòng họp A" · Chấp nhận / Từ chối, đếm 60 giây | Gộp nhiều người. Ai trả lời trước thì thẻ biến mất ở mọi người |
| **Khoá phòng** (F-WLD-07) | Chip phòng: công tắc "Khoá phòng"; khoá xong toast "Đã khoá Phòng họp A. Người ngoài cần xin vào" | Tự mở khi người cuối rời. Chủ xóm/quản lý vào thẳng: người trong phòng nhận "Hà (quản lý) đã vào" |
| **Cài đặt thiết bị** (dialog từ dock "Thêm", F-MED-06, F-ACC-09) | Camera, micro, loa; làm mờ nền; Chất lượng gửi đi: Tự động · Tiết kiệm · Chuẩn · Cao; Chất lượng nhận về: Tự động · Tiết kiệm dữ liệu · Chỉ âm thanh; Chia sẻ màn hình: Văn bản sắc nét · Video mượt; âm lượng | Nhãn trên đầu dialog: "Chỉ trên thiết bị này". "Cao" chỉ hiện khi mạng đủ, kèm cảnh báo tốn pin và mạng. Mạng yếu: toast "Mạng đang yếu. Chuyển sang Tiết kiệm?" (không tự đổi) |
| **Chia sẻ màn hình** (F-MED-05, F-MED-07) | Chọn chế độ Văn bản sắc nét / Video mượt → trình duyệt chọn cửa sổ. Người xem: ô chia sẻ lớn trong dải video, bấm để phóng to lớp phủ | Đang chia sẻ: viền đỏ mảnh quanh nút + "Dừng chia sẻ". Có máy chiếu: hiện thêm trên tường phòng |
| **Biểu cảm** (F-WLD-12) | Bảng 6 biểu cảm (phím 1–6) | |
| **Thông báo trong xóm** (F-NTF-01, F-WLD-11) | Toast: người vào phòng (tắt được), nhắc sự kiện "Workshop Git bắt đầu sau 10 phút · Đi tới", mở khu mới (pháo hoa trên bản đồ + toast) | |

**Trạng thái của S10:**

| Trạng thái | Hiển thị |
|---|---|
| Đang tải | Màn che `bg` có tên xóm + thanh tiến độ tải bản đồ ("Đang tải bản đồ…", "Đang kết nối…"); HUD hiện dần khi xong |
| Mất kết nối | Băng trên cùng màu `warning-soft`: "Mất kết nối. Đang thử lại…"; nhân vật người khác mờ đi; tự nối lại trong 10 giây |
| Media lỗi | Ô video "Không nối được video" + "Thử lại"; vẫn đi và chat được |
| Xóm đầy | "Nhóm CTDL đang đủ 50 người. Thử lại sau ít phút" |
| Không có quyền | "Bạn chưa phải thành viên của xóm này" + "Xin tham gia" (xóm riêng tư) |
| WebGL không chạy | "Trình duyệt này không vẽ được bản đồ. Bật tăng tốc phần cứng hoặc dùng Chrome, Edge, Firefox, Safari mới" |

### S11 · Bảng trắng và ghi chú (lớp phủ)

- Mở khi nhấn X cạnh đồ vật bảng trắng hoặc bảng ghi chú. Lớp phủ gần toàn màn hình (cách mép 16 px, bo `xl`), bản đồ mờ phía sau.
- Thanh trên: tên ("Bảng trắng · Phòng họp A"), ảnh những người đang sửa, "Đã lưu", "Đóng (Esc)". Dải video thu thành cột góc phải, dock vẫn còn (mic, camera).
- Bảng trắng dùng giao diện tldraw, đổi theme theo token; con trỏ có tên và màu từng người. Ghi chú dùng Tiptap, chữ `lg` rộng tối đa 680.
- **Trạng thái**: đang đồng bộ; mất mạng ("Đang làm ngoại tuyến, sẽ đồng bộ khi có mạng"); chỉ xem (khách hoặc điện thoại).

### S12 · Sự kiện (xem)

Panel trong xóm hoặc trang riêng: chip loại (họp / làm việc / giải trí / khác), tên, giờ, lặp lại, phòng tổ chức ("Đi tới"), người tổ chức, mô tả, trả lời (Tham gia · Có thể · Không), danh sách trả lời, bình luận. Đang diễn ra: nhãn "Đang diễn ra" + số người đang có mặt. Đã xong: biên bản (ghi chú), tài liệu đính kèm (liên kết kệ của phòng), danh sách có mặt.

### S13 · Tạo / sửa sự kiện

Dialog 560: tên, loại (segmented có icon), ngày, giờ bắt đầu–kết thúc, lặp lại (không / hằng ngày / hằng tuần / tuỳ chỉnh), phòng tổ chức (chọn từ danh sách phòng, hiện trùng lịch), giữ chỗ phòng (công tắc), riêng tư (chỉ người được mời), mô tả, tự bật nhịp chung, tự mở ghi chú làm biên bản. Nút "Tạo sự kiện". Lỗi trùng giờ: "Phòng họp A đã có lịch 20:00–21:00".

### S14 · Quản lý xóm

Trang có tab dọc: Tổng quan (thống kê online theo giờ, tụ họp tuần, F-ADM-06) · Thành viên (bảng: ảnh, tên, vai trò, ngày vào, hoạt động gần nhất; đổi vai trò, mời ra, chặn) · Lời mời (link, hạn, số lần dùng) · Phòng (tên phòng, công khai/riêng tư, chế độ, danh sách được vào; **chỉ chủ xóm và quản lý đổi tên phòng**; tên phòng không đổi theo sự kiện, sự kiện chỉ hiện "Đang có lịch: …" trên chip phòng) · Kiểm duyệt (báo cáo bài, tài liệu) · Xóm (tên, mô tả, hiển thị, link đẹp từ cấp 3, xoá xóm).

### S15 · Trình chỉnh map (P1)

Toàn màn hình: bản đồ ở giữa, thanh công cụ trái (chọn, đặt đồ, vẽ phòng, xoá), panel phải (thuộc tính phòng/đồ vật), thanh trên (Hoàn tác, Làm lại, "Xem trước", "Lưu"). Không hỗ trợ điện thoại.

### S16 · Tóm tắt

Tóm tắt sinh tự động sau tụ họp, sự kiện, phiên tập trung dài; người dùng sửa rồi mới đăng. Nội dung: tiêu đề, thời lượng, người tham gia, phòng, ảnh bảng trắng, link ghi chú, tài liệu; nút "Đăng lên bảng tin", "Tạo thẻ chia sẻ". Bản nháp chỉ người tham gia thấy.

### S17 · Thông báo

Danh sách nhóm theo Hôm nay / Tuần này / Cũ hơn; lọc: Tất cả · Nhắc đến · Sự kiện · Xóm. Mỗi dòng: ảnh, câu, thời gian, chấm chưa đọc, hành động nhanh (Chấp nhận lời mời, Đi tới). "Đánh dấu đã đọc hết". Chuông ở thanh trên mở bản rút gọn 8 mục.

### S18 · Cài đặt

Cài đặt chia **ba tầng** (theo `_decisions.md`). Mỗi trang ghi rõ phạm vi bằng nhãn ngay dưới tiêu đề:

| Tầng | Ở đâu trong UI | Nhãn phạm vi | Mục |
|---|---|---|---|
| **Cài đặt tài khoản** (F-ACC-03…07, 10, 11) | `/settings`: Tài khoản · Giao diện · Thông báo · Riêng tư · Tập trung · Hiển thị | "Áp dụng trên mọi thiết bị" | Email, đăng nhập, xoá tài khoản, tải dữ liệu của tôi; giao diện Sáng/Tối/Theo hệ thống, ngôn ngữ, múi giờ, giảm chuyển động; thông báo theo loại × kênh (trong app, đẩy, email) dạng bảng công tắc theo ma trận `02-domain.md` §6.4; riêng tư (ai nhắn tin riêng được, ai thấy mình online, hiện "đang tập trung", hiện trong tóm tắt); tập trung (nhịp mặc định, trả lời hỏi thăm qua thông báo đẩy, tự mở mic giờ nghỉ, nhập nhịp chung: Hỏi mỗi lần / Luôn nhập / Không nhập); hiển thị (bong bóng chat, tên trên bản đồ ở mức vừa: Mọi người / Bạn bè / Không ai) |
| **Cài đặt trong xóm** (F-ACC-08) | Menu thẻ xóm → "Cài đặt trong xóm này", và `/settings` tab "Xóm" (danh sách xóm, mỗi dòng có các công tắc) | "Chỉ trong xóm này" | Tắt thông báo xóm này (vẫn nhận xin vào khi mình đang trong phòng và nhắc sự kiện mình tham gia), tắt thông báo chat cả xóm, ghim xóm lên đầu (tối đa 5) |
| **Cài đặt thiết bị** (F-ACC-09, F-MED-06) | `/settings` tab "Thiết bị", dialog cài đặt thiết bị trong xóm, kiểm tra thiết bị | "Chỉ trên thiết bị này" + icon máy tính | Camera, micro, loa, lật hình mình, làm mờ nền / ảnh nền, lọc tiếng ồn, bật mic/camera khi vào, bỏ qua kiểm tra thiết bị, chất lượng gửi/nhận, chế độ chia sẻ màn hình, âm lượng (chung, radio, hiệu ứng), mức zoom và bố cục panel lần cuối |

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

Cột trái nhóm mục theo tầng với eyebrow "TÀI KHOẢN" / "XÓM" / "THIẾT BỊ NÀY" để người dùng hiểu thay đổi đi đâu. Cài đặt tài khoản lưu ngay khi đổi (toast "Đã lưu"); cài đặt thiết bị lưu vào trình duyệt, không có toast.

### S19 · Diện mạo (đồ của tôi)

Giống bước 2 onboarding, thêm: tab "Đồ của tôi" (món `wearable` đã có), tab "Cửa hàng đồ mặc" (giá Xu, xem thử trên nhân vật trước khi mua), số dư ví ở góc. Mua: dialog xác nhận "Mua Mũ len với 80 Xu?".

### S20 · Lỗi và trạng thái hệ thống

404 ("Không tìm thấy trang này" + về Bảng tin), 500 ("Xóm đang gặp sự cố. Thử lại sau ít phút"), bảo trì, trình duyệt không hỗ trợ. Minh hoạ: một góc bản đồ trống với linh vật.

## 3. Luồng chính

### L1 · Lần đầu vào xóm (mục tiêu < 30 giây từ link mời) · F-ADM-03, F-ACC-01, F-MED-03

| Bước | Người dùng | Hệ thống | Thời gian |
|---|---|---|---|
| 1 | Bấm link mời | Trang lời mời; chưa có tài khoản → "Tiếp tục với Google" | 0–5 s |
| 2 | Chọn tài khoản Google | Tạo user, tên lấy từ Google, nhân vật ngẫu nhiên | 5–12 s |
| 3 | (Bỏ qua tạo nhân vật: "Để sau") | Vào thẳng kiểm tra thiết bị; trình duyệt hỏi quyền camera/mic | 12–20 s |
| 4 | "Vào xóm" | Tải bản đồ song song từ bước 3; xuất hiện ở sảnh; toast "Chào An. Đi lại bằng WASD hoặc bấm vào bản đồ" | 20–28 s |
| 5 | | Gợi ý một lần: mũi tên chỉ tới tủ tài liệu và người gần nhất | |

Quy tắc: không bắt buộc onboarding đầy đủ trước khi vào; nhắc tạo nhân vật sau 10 phút ở trong xóm (thẻ nhỏ, đóng được).

### L2 · Vào phòng đang khoá → xin vào · F-WLD-07, F-WLD-08

1. An đi tới cửa Phòng họp A (biển ổ khoá trên cửa). World chặn ở ranh giới.
2. HUD hiện thẻ "Phòng họp A đang khoá · 5 người" + "Xin vào".
3. Bấm "Xin vào" → thẻ chuyển "Đang chờ người trong phòng trả lời…" + vạch 60 giây + "Huỷ".
4. Người trong phòng thấy thẻ xin vào (âm báo nhẹ). Hà bấm "Chấp nhận" → thẻ biến mất ở mọi người.
5. An nhận toast "Hà đã cho bạn vào", ranh giới mở cho An, An bước vào, nghe và thấy cả phòng.
6. Nhánh: từ chối hoặc hết 60 giây → "Chưa ai mở cửa" + "Nhắn tin cho phòng" (mở chat tin riêng với người tổ chức nếu có sự kiện).

### L3 · Gặp nhau (lại gần) · F-MED-01, F-WLD-10

1. An đi trong sảnh, Minh ở cách < 3 ô.
2. Trong ≤ 1 giây ô video của Minh xuất hiện ở dải video (trượt vào 200 ms), âm thanh tăng dần.
3. Đi xa > 3,6 ô: ô video mờ và rút ra; không có hộp thoại nào.
4. Ở mức zoom vừa/toàn cảnh: không có ô ở dải video cho người ngoài phạm vi; âm thanh vẫn theo vị trí nhân vật.

### L4 · Tạo sự kiện → nhắc → "Đi tới" · F-CAL-01, F-CAL-03, F-CAL-04, F-WLD-15

1. Vy mở Lịch (panel hoặc nhấn X ở tấm lịch sảnh) → "Tạo sự kiện" → điền (S13) → "Tạo sự kiện".
2. Thành viên nhận thông báo; trả lời Tham gia/Có thể/Không từ thông báo, bảng tin hoặc panel lịch.
3. Trước 10 phút: thông báo đẩy + toast trong xóm "Workshop Git bắt đầu sau 10 phút · Sân khấu" + "Đi tới".
4. Bấm "Đi tới": nhân vật tự đi tới phòng (đường đi hiện chấm mờ trên bản đồ, bấm bất kỳ phím đi nào để huỷ). Ở ngoài xóm: mở xóm (qua kiểm tra thiết bị nếu cần) rồi tự đi.
5. Khi diễn ra: biển sự kiện trên bản đồ, chip phòng "Đang có lịch: Workshop Git"; nhịp chung và ghi chú biên bản tự bật nếu đã chọn.
6. Sau: tóm tắt nháp cho người tổ chức (S16).

### L5 · Tải tài liệu lên kệ · F-FIL-02, F-FIL-06

1. Bước vào Phòng Giải tích → panel kệ tự mở thu gọn "Kệ Phòng Giải tích · 12 tài liệu".
2. Kéo tệp vào panel (hoặc "Tải lên") → dòng tài liệu có thanh tiến độ.
3. Xong: "Đã thêm vào kệ"; sprite kệ trên bản đồ đổi trạng thái nếu qua ngưỡng đầy.
4. Lỗi: sai loại tệp ("Xóm nhận PDF, ảnh, Word, PowerPoint, Excel, văn bản, zip"), quá cỡ, kệ đầy ("Kệ cấp 1 đã đủ 20 tài liệu. Nâng cấp kệ hoặc dùng tủ tài liệu").
5. Sau này: 3 người khác mở trong 7 ngày → "+5 Xu · tài liệu được chia sẻ" ở chip ví.

### L6 · Mua đồ bằng quỹ (có bình chọn) · F-ECO-04, F-ECO-05, F-ECO-06

1. Hà (quản lý) mở Cửa hàng → tab Đồ trong xóm → Máy chiếu 300 Xu → "Mua bằng quỹ" → dialog xác nhận → chế độ chỉnh đồ vật để đặt → "Xong". Sổ quỹ ghi "Hà mua Máy chiếu −300 Xu".
2. Món > 500 Xu (ví dụ Máy quay 600): nút "Mở bình chọn" → dialog (lý do, hạn 48 giờ (đề xuất)).
3. Thành viên nhận thông báo; thẻ bình chọn trong panel quỹ: "Đồng ý" / "Không đồng ý", tiến độ "7/12 · cần 7".
4. Quá nửa thành viên đồng ý → server mua, đặt món vào kho chờ đặt; toast cho cả xóm "Xóm đã có Máy quay".
5. Hết hạn chưa đủ: "Bình chọn không đủ phiếu"; quỹ không bị trừ.

### L7 · Phiên tập trung và nhịp chung · F-FOC-01, F-FOC-02, F-FOC-03

1. Trong Góc yên lặng, chip phòng: "Phòng đang theo nhịp 50/10, còn 23 phút" + "Nhập nhịp".
2. Bấm "Nhập nhịp" → phiên tập trung bắt đầu theo chu kỳ đang chạy; chip dock thành đồng hồ đếm xuống; nhân vật có biểu tượng tai nghe; trạng thái `focusing`.
3. Không có nhịp chung: "Bắt đầu tập trung" → chọn Tự do / 25/5 / 50/10; ai trong phòng cũng bật được nhịp chung bằng "Bật nhịp chung cho phòng".
4. Giờ nghỉ: chip chuyển xanh "Nghỉ 10 phút"; tự mở mic nếu đã bật tuỳ chọn.
5. Khoảng 60 phút: "Vẫn đang tập trung chứ?" → "Vẫn đang" (Enter). Không trả lời 10 phút: phiên kết thúc ở lần trả lời gần nhất.
6. Dừng: tóm tắt nhỏ "1 giờ 15 phút · +15 Xu · một cây mới trong vườn".

## 4. Responsive và mobile web

| Kích thước | Ngoài xóm | Trong xóm |
|---|---|---|
| ≥ 1280 | Ba cột (bảng tin) | Đủ HUD như S10 |
| 1024–1279 | Hai cột | Panel phải 320; dải video tối đa 4 ô |
| 768–1023 (tablet) | Một cột + ngăn kéo | Panel thành sheet phủ bên phải; bản đồ nhỏ ẩn mặc định |
| < 768 (điện thoại) | Một cột, thanh dưới (Bảng tin · Khám phá · Thông báo · Tôi) | **Bản rút gọn** (đề xuất): bản đồ, chạm để đi, thẻ xóm thu nhỏ, dock 5 nút (mic, camera, chat, người, thêm), tối đa 2 ô video; chat và panel là sheet dưới. Không: chỉnh đồ vật, trình chỉnh map, chia sẻ màn hình, làm mờ nền; bảng trắng và ghi chú chỉ xem |

Kiểm tra: không cuộn ngang ở 390 px và 1280 px; vùng chạm ≥ 44 px trên cảm ứng.

## 5. Đề xuất glossary

Chữ giao diện cần có trong `00-glossary.md` mà hiện chưa có (agent này không sửa glossary):

| Đề xuất UI | Code gợi ý | Ghi chú |
|---|---|---|
| cửa hàng | `Shop` | Nơi mua món; `_decisions.md` có dùng |
| sổ quỹ | `FundLedger` (khung nhìn của `LedgerEntry` theo space) | `_decisions.md` có dùng "Sổ quỹ" |
| thanh điều khiển | `Dock` | Thanh nút media + công cụ ở đáy HUD |
| bản đồ nhỏ | `Minimap` | |
| xem toàn cảnh | `ZoomLevel: far` | Nút và mức zoom; `12-world.md` dùng `far` |
| chế độ chỉnh đồ vật | `EditMode` | Khác với trình chỉnh map (P1) |
| biên bản | (ghi chú gắn với `Meetup`) | `_decisions.md` có dùng |
| tủ đồ / đồ của tôi | `UserItem` | Glossary có "đồ của tôi"; brief dùng "tủ đồ nhân vật". Đề xuất giữ "Diện mạo" cho màn hình, "Đồ của tôi" cho tab, không thêm "tủ đồ" để tránh lẫn với **tủ tài liệu** |
| đi tới | `goTo` (lệnh tự đi) | Nút trên sự kiện, danh sách người |
| ngoại tuyến | | Trạng thái mất mạng trong bảng trắng |
| lật hình mình | `mirrorSelf` | Có trong `_decisions.md` (cài đặt thiết bị) |

## 6. Ghi chú cho agent khác

- **Thế giới (`12-world.md`)**: màu ổ khoá trên bản đồ nên dùng token `lock` (đất nung `#B04520` / tối `#EE9F80`) thay vì đỏ `#e5484d`, vì đỏ đã dành cho bận, lỗi, REC. "Đang họp / có lịch" dùng `accent` (`#3D53D3`).
- **Protocol**: thẻ xin vào cần thời điểm hết hạn từ server để mọi người đếm cùng mốc 60 giây.

## 7. Lịch sử thay đổi

| Ngày | Phiên bản | Thay đổi |
|---|---|---|
| 17/10/2026 | 0.1 | Bản đầu: 20 màn hình, HUD trong xóm, 7 luồng chính, cài đặt 3 tầng, tên phòng chỉ chủ xóm/quản lý đổi |
