# 01 · Sản phẩm

> Tên theo `00-glossary.md`. Luật chi tiết (quyền, Xu, máy trạng thái): `02-domain.md`. Số có "(đề xuất)" là mặc định, cân bằng lại sau beta.
> Nguồn: PRD v1.0 (`docs/_source/prd-v1.html`), PRD v2 (`docs/index.html`), `spec/_decisions.md`. Khi mâu thuẫn, `_decisions.md` và spec này đúng.

## 1. Tầm nhìn

Xóm là không gian ảo 2D trên trình duyệt để một nhóm (lớp, CLB, team, nhóm bạn) **sinh hoạt cùng nhau**: làm việc tập trung, họp, làm dự án, giải trí, tổ chức sự kiện. Mỗi nhóm có một xóm riêng: đi bằng nhân vật, lại gần là nói chuyện, bước vào phòng là cả phòng nghe nhau, bảng trắng, ghi chú, tài liệu và lịch nằm ngay trên bản đồ. Thời gian sinh hoạt thật biến thành Xu; cả nhóm góp Xu để sắm đồ, mở khu mới và nâng cấp xóm. Phần thưởng lớn nhất thuộc về cả nhóm, không phải về riêng ai.

## 2. Người dùng mẫu

| Người | Bối cảnh | Cần | Thành công khi |
|---|---|---|---|
| **An**, sinh viên năm 3 | Nhóm bạn 4–6 người, tối nào cũng ngồi làm bài và trò chuyện | Vào nhanh, thấy bạn đang online, bảng trắng, ngồi tập trung cùng nhau | Cả buổi 2 giờ không phải đổi ứng dụng; quay lại mỗi tối vì chuỗi đôi, vườn, công trình của nhóm |
| **Vy**, trưởng CLB | Workshop 30–40 người mỗi tháng, chia nhóm thảo luận rồi gom lại | Sân khấu, phòng nhỏ cho từng nhóm, lịch sự kiện, nhắc thành viên | Chia nhóm không cần tạo thêm cuộc gọi; ≥ 5 người đến đúng giờ |
| **Thầy Hùng**, giảng viên | Giờ tiếp sinh viên online | Phòng riêng có quyền vào, khoá phòng khi đang nói chuyện riêng, chia sẻ màn hình | Sinh viên ghé hỏi mà không cần hẹn; người sau chờ bằng "Xin vào" thay vì xông vào |
| **Team Minh**, 6 người làm dự án | Startup sinh viên/nhóm đồ án làm việc từ xa | Phòng họp đứng hằng ngày, góc làm việc yên lặng, kệ tài liệu dự án, lịch họp lặp lại | Họp 15 phút bắt đầu đúng giờ; tài liệu dự án nằm đúng phòng; ai cũng thấy ai đang tập trung |

## 3. Mục tiêu và chỉ số

| Nhóm | Chỉ số | Mục tiêu | Nguồn |
|---|---|---|---|
| Vào nhanh | Từ bấm link mời tới đứng trong phòng (đã có tài khoản) | < 30 giây | PRD v1 |
| | Tải space (map + kết nối) | < 5 giây | PRD v1 |
| Realtime | Trễ vị trí giữa hai người, p95 | < 150 ms | PRD v1 |
| | Từ lúc lại gần tới thấy video | < 3 giây (đích 1 giây) | PRD v1 |
| | Cuộc gọi kết nối thành công (kể cả wifi trường) | ≥ 95% | PRD v1 |
| Quy mô | Người/space · đồng thời toàn hệ thống | 50 · 200 | PRD v1 |
| | FPS với 50 avatar, laptop tầm trung | 60 | PRD v1 |
| Giữ chân | Người dùng beta quay lại tuần 2 | ≥ 40% | PRD v2 |
| | Tụ họp mỗi tuần trong beta | ≥ 20 | PRD v1 (đổi "phiên học nhóm" → tụ họp) |
| | Space hoạt động mua ≥ 1 món trong tuần đầu | ≥ 60% | PRD v2 |
| | Space hoạt động mở ≥ 1 khu trước khi hết beta | ≥ 1 khu | PRD v2 |
| | Người dùng hoạt động có chuỗi ≥ 7 ngày | ≥ 25% (đề xuất) | |
| | Sự kiện có ≥ 5 người có mặt mỗi tuần | ≥ 10 (đề xuất) | |
| Chất lượng kinh tế | Xu đến từ hoạt động bị đánh dấu nghi gian lận | < 5% | PRD v2 |
| | Người dùng chạm trần Xu ngày | < 10% (đề xuất) | |
| Hài lòng | Điểm SUS sau beta | ≥ 70 | PRD v1 |
| | Người dùng beta thật (lớp, CLB, team) | ≥ 100 | PRD v1 |

## 4. Danh mục tính năng

Quy ước mã: `F-<NHÓM>-<số>`, **ổn định mãi mãi** (bỏ tính năng thì ghi "Đã bỏ", không tái dùng mã). Issue, PR, test E2E gắn mã này.
P0: bắt buộc cho bản bảo vệ/beta. P1: nên có, làm khi P0 của mảng đã ổn. P2: nếu còn thời gian.
Thứ tự làm thực tế theo **bản đầu (v1)** ở §4.15: chỉ 27 trong 51 P0 thuộc v1, 24 P0 còn lại làm ở các bản sau. Cột ưu tiên của từng tính năng không đổi.
Cột "Mã cũ" trỏ về PRD v1 (A1…E5).

| Nhóm | Mã | Spec liên quan |
|---|---|---|
| Mạng xã hội | `SOC` | 05, 11 |
| Thế giới | `WLD` | 04, 12, 13 |
| Media | `MED` | 03, 04 |
| Cộng tác | `COL` | 03 |
| Chat | `CHT` | 04, 02 §4.10 |
| Tài liệu | `FIL` | 02 §4.9, 05 |
| Lịch | `CAL` | 02 §4.4 |
| Tập trung | `FOC` | 02 §4.1–4.2 |
| Kinh tế | `ECO` | 02 §3 |
| Gamification | `GAM` | 02 §3–4 |
| Quản lý space | `ADM` | 02 §2 |
| Thông báo | `NTF` | 05 |
| Tài khoản và cài đặt | `ACC` | 02 §5–6 |

### 4.1 Mạng xã hội (SOC)

| Mã | Ưu tiên | Tính năng (theo người dùng) | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-SOC-01 | P0 | Hồ sơ: ảnh đại diện, tên hiển thị, `@handle`, giới thiệu, trường/nơi làm, kỹ năng, cấp, chuỗi | `/u/:handle` tải < 1 s p95; `handle` duy nhất, chữ thường `[a-z0-9_]{3,30}` (khớp `06-data.md`); đổi handle tối đa 1 lần/30 ngày (đề xuất) | F-ACC-01 | A2 |
| F-SOC-02 | P0 | Theo dõi người; danh sách bạn bè (theo dõi lẫn nhau); thấy bạn đang ở xóm nào. Theo dõi xóm khi không phải thành viên: để sau (§8) | Bạn bè online hiện "Đang ở <xóm>" trong ≤ 5 s sau khi họ vào; người bật ẩn trạng thái (F-ACC-06) không hiện | F-SOC-01 | A3 |
| F-SOC-03 | P0 | Bài đăng chữ + ảnh (tối đa 4 ảnh), cảm xúc, bình luận. Người xem theo `02-domain.md` §5.1; v1 bài trong xóm luôn chỉ thành viên thấy, chưa có nút chọn người xem | Đăng xong người đọc được bài đang mở bảng tin thấy "Có bài mới" ≤ 3 s; ảnh ≤ 10 MB, tự nén | F-SOC-01 | A4 |
| F-SOC-04 | P0 | Bảng tin: bài của các xóm mình là thành viên và của người mình theo dõi (chỉ bài mình đọc được) | Mới nhất trước, không xếp hạng, 20 bài/trang, cursor; p95 < 500 ms với 10.000 bài; thanh "Có bài mới" không cần tải lại; cảm xúc gộp ("An, Bình và 3 người khác"); cuối phần bài mới có dòng "Bạn đã xem hết bài mới" | F-SOC-03 | A5 |
| F-SOC-05 | P1 | Tóm tắt (`Recap`) sau tụ họp, sự kiện hoặc phiên tập trung ≥ 60 phút: thời lượng, ai tham gia, ảnh bảng trắng, link ghi chú; người dùng sửa rồi mới đăng; bài ghi "cùng với" những người có mặt và hiện trên hồ sơ của họ | Bản nháp sinh ≤ 30 s sau khi tụ họp/sự kiện kết thúc; không tự đăng; chỉ người có mặt thấy nháp; mỗi buổi tối đa một bài recap (ai đăng trước, người khác thấy bài đó) | F-GAM-02, F-CAL-01 | D4 |
| F-SOC-06 | P2 | Thẻ chia sẻ đẹp (ảnh PNG) cho recap/chuỗi/Wrapped để đăng bảng tin hoặc mạng ngoài | Ảnh 1200×630 sinh ≤ 3 s; không lộ tên người khác nếu họ tắt "hiện trong recap" (F-ACC-06) | F-SOC-05 | |
| F-SOC-07 | P2 | Tìm kiếm người và xóm công khai | Kết quả ≤ 300 ms p95; xóm `private`/`unlisted` không bao giờ xuất hiện | F-SOC-01 | A7 |
| F-SOC-08 | P2 | Khám phá: xóm công khai đang đông, "Xóm nổi bật" (cấp 4), "Xóm đẹp tuần này" (5 sao) | Danh sách cập nhật ≤ 1 phút; chỉ `visibility = public` | F-GAM-01, F-GAM-07 | |
| F-SOC-09 | P2 | Gợi ý kết bạn (bạn của bạn, cùng xóm) | ≤ 10 gợi ý, không gợi ý người đã chặn | F-SOC-02 | A8 |
| F-SOC-10 | P1 | Chặn và báo cáo người dùng, bài, bình luận | Người bị chặn không DM, không thấy bài, không theo dõi được; báo cáo vào hàng chờ của Owner/Admin (trong xóm) hoặc hệ thống | F-ADM-05 | E3 |
| F-SOC-11 | P1 | Thẻ "Đang có người" trên bảng tin, **chỉ cho thành viên xóm**: phòng nào đang có tụ họp (≥ 3 người) hoặc sự kiện đang diễn ra, avatar những người đang ở đó, nút **Vào** | Hiện ≤ 30 s sau khi tụ họp/sự kiện bắt đầu, mất khi kết thúc; người ngoài xóm không bao giờ thấy; tôn trọng "Riêng tư hiển thị" | F-SOC-04, F-WLD-15 | |

### 4.2 Thế giới 2D (WLD)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-WLD-01 | P0 | Bản đồ Tiled nhìn nghiêng 3/4, camera theo nhân vật | Map mẫu tải < 5 s trên 4G; 60 FPS với 50 avatar trên laptop tầm trung | 12-world | B1 |
| F-WLD-02 | P0 | Di chuyển bằng WASD/mũi tên hoặc bấm/chạm điểm đến; va chạm tường và đồ vật | Server từ chối bước nhanh hơn tốc độ tối đa và kéo về; `avatar:move` ≤ 20 lần/s; tìm đường khi bấm điểm đến ≤ 50 ms | F-WLD-01 | B2 |
| F-WLD-03 | P0 | Đồng bộ vị trí nhiều người, mượt nhờ dự đoán và nội suy | p95 < 150 ms trên wifi trường/4G; mất 1–2 gói không giật; rớt mạng tự nối lại ≤ 10 s và tải lại vị trí mọi người | 04-realtime | B3 |
| F-WLD-04 | P0 | Tên và trạng thái trên avatar (online, away, busy, đang tập trung) | Đổi trạng thái hiện cho người khác ≤ 1 s; `away` sau 10 phút không thao tác | F-ACC-05 | B4 |
| F-WLD-05 | P0 | Zone (phòng): ranh giới rõ, chế độ trò chuyện / yên lặng / sân khấu; zone công khai / riêng tư theo `zone_access` | Vào zone: nghe/thấy mọi người trong zone ≤ 2 s, người ngoài không nghe được; người không có quyền bị chặn ở ranh giới kèm lý do; zone yên lặng tự tắt mic/cam, ra khỏi thì khôi phục | F-MED-02 | B5 |
| F-WLD-06 | P0 | **Đặt tên phòng**: mỗi xóm đặt tên riêng cho từng zone (mặc định theo mẫu) | Chỉ Owner/Admin đổi; tên 1–40 ký tự, duy nhất trong xóm; tên mới hiện cho mọi người ≤ 2 s. Tên **không** đổi theo sự kiện | F-ADM-02 | |
| F-WLD-07 | P0 | **Khoá phòng**: người trong một zone công khai bấm khoá khi đang họp | Ổ khoá hiện trên bản đồ ở mọi mức zoom ≤ 1 s; người ngoài bị chặn ở ranh giới; khoá tự mở ≤ 2 s sau khi người cuối rời zone; zone riêng tư không có nút khoá | F-WLD-05 | |
| F-WLD-08 | P0 | **Xin vào**: người ngoài phòng khoá bấm "Xin vào", người trong phòng chấp nhận/từ chối | Mọi người trong zone nhận lời xin ≤ 1 s; không ai trả lời trong 60 s → hết hạn; được chấp nhận thì có 2 phút để bước vào; Owner/Admin và khách mời sự kiện đang diễn ra vào thẳng (người trong phòng được báo) | F-WLD-07 | |
| F-WLD-09 | P0 | Đồ vật tương tác: đứng cạnh, nhấn X để mở (bảng trắng, ghi chú, tủ, kệ, lịch…) | Gợi ý "Nhấn X" hiện khi cách ≤ 1 ô; mở lớp phủ ≤ 500 ms, video vẫn chạy ở góc | F-COL-01 | B6 |
| F-WLD-10 | P0 | Nhìn toàn cảnh: 3 mức zoom gần/vừa/toàn cảnh; ở toàn cảnh thấy ai ở đâu, zone đang họp "🎥 4", ổ khoá, biển sự kiện | Mọi avatar của space nhận được ở mọi mức zoom; chuyển zoom 60 FPS; âm thanh luôn theo vị trí avatar, không theo camera | F-WLD-03 | (sửa QĐ-4) |
| F-WLD-11 | P0 | Khu (area) mở dần: khu chưa mở phủ "công trường" + thanh tiến độ, tường chặn ở cửa | Sửa client cũng không đi vào khu khoá (world chặn); mở khu → mọi người thấy pháo hoa cùng lúc ≤ 2 s | F-GAM-03 | |
| F-WLD-12 | P1 | Biểu cảm (emote) trên đầu avatar: 👋 ❤️ 😂 ✋ 🎉 👏 | Hiện 3 s; tối đa 1 emote/s mỗi người; cấp xóm 2 mở bộ emote riêng của xóm | | B8 |
| F-WLD-13 | P1 | Sân khấu: zone chế độ `stage`, chỉ người trên sân khấu nói, cả zone nghe | Khán giả tối đa 50 (cấp xóm 4: 100); người điều hành mời/hạ người nói ≤ 1 s; khán giả giơ tay | F-MED-02 | B7 |
| F-WLD-14 | P1 | Trình chỉnh map: kéo thả đồ vật, đặt/đổi tên zone, quyền vào zone | Chỉ Owner/Admin; lưu xong mọi người thấy ≤ 2 s; không đặt đồ chồng tường/đồ khác | F-ECO-04 | B9 |
| F-WLD-15 | P1 | Đi tới: bấm tên một người hoặc nút "Đi tới" của sự kiện → avatar tự đi tới | Tìm đường tới ô trống gần nhất; dừng khi người dùng bấm phím di chuyển | F-WLD-02 | B10 |
| F-WLD-16 | P2 | Đi theo người khác; gọi mọi người tới chỗ mình | Người được gọi nhận lời mời, chấp nhận thì tự đi tới | F-WLD-15 | B10 |
| F-WLD-17 | P0 | Nhân vật ghép lớp (body, outfit, hair), chọn lần đầu vào | Trình tạo nhân vật hiện xem trước 4 hướng; đổi diện mạo hiện cho người khác ≤ 2 s | 13-avatar | A2 |

### 4.3 Media (MED)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-MED-01 | P0 | Lại gần (proximity): âm thanh/video tự nối khi đứng gần, ngoài mọi zone | Bật khi < 3 ô, tắt khi > 3,6 ô; video hiện ≤ 1 s (tối đa 3 s); âm lượng giảm theo khoảng cách, thấp nhất 15% trước khi ngắt; nhận tối đa 12 luồng video, ưu tiên gần nhất; không nhận luồng nào ngoài bán kính (kiểm bằng thống kê LiveKit) | F-WLD-03 | C1 |
| F-MED-02 | P0 | Gọi theo zone: mọi người trong zone nghe/thấy nhau qua media room `zone-{zoneId}` | Token chỉ cấp sau khi kiểm tra quyền, hết hạn 1 giờ; ra khỏi zone thì bị rút ≤ 2 s | F-WLD-05 | C2 |
| F-MED-03 | P0 | Kiểm tra thiết bị (prejoin): chọn camera, mic, loa, thử tiếng, xem ai đang trong xóm | Lần sau nhớ thiết bị (cài đặt thiết bị); vào thẳng nếu đã chọn "không hỏi lại"; bật/tắt mic, cam bằng phím M, V | F-ACC-09 | C3 |
| F-MED-04 | P0 | Làm mờ nền, thay ảnh nền, chạy trên máy người dùng | Không gửi khung hình lên server; FPS < 24 thì tự tắt và báo | F-MED-03 | C4 |
| F-MED-05 | P1 | Chia sẻ màn hình trong zone; chế độ Văn bản (1080p15, `detail`) hoặc Video | Người trong zone thấy ≤ 2 s; chữ cỡ 12 pt đọc được ở chế độ Văn bản | F-MED-02 | C5 |
| F-MED-06 | P0 | Cài đặt chất lượng: gửi Tự động/Tiết kiệm/Chuẩn/Cao; nhận Tự động/Tiết kiệm dữ liệu/Chỉ âm thanh | "Chỉ âm thanh" không nhận gói video nào; lưu ở cài đặt thiết bị | F-ACC-09 | |
| F-MED-07 | P1 | Máy chiếu: chia sẻ màn hình hiện thành hình trên tường zone, đi lại vẫn thấy | Cần món `projector`; hình cập nhật ≥ 10 FPS | F-ECO-04 | |
| F-MED-08 | P1 | Đo tập trung bằng camera (tự bật), chỉ lưu số giây | Mặc định tắt; chỉ lưu `focus_seconds`, không lưu hình; không ảnh hưởng Xu | F-FOC-01 | C6 |
| F-MED-09 | P1 | Filter khuôn mặt AR (kính, mũ) | ≥ 24 FPS trên laptop tầm trung, tự tắt nếu thấp hơn | F-MED-04 | C7 |
| F-MED-10 | P2 | Nhân vật nháy mắt, mấp máy môi theo khuôn mặt thật khi tắt cam | Chạy trên máy, không gửi khung hình | F-MED-08 | C8 |
| F-MED-11 | P2 | Máy quay: ghi buổi họp/workshop lưu 30 ngày | Chỉ ghi khi **mọi người** trong zone đồng ý; đèn REC trên đầu mọi người; trừ quỹ 50 Xu/giờ; tự dừng khi quỹ hết | F-ECO-04 | (mới, PRD v1 loại) |
| F-MED-12 | P0 | Tắt mic người khác (Owner/Admin, chủ sự kiện) | Người bị tắt thấy thông báo; tự bật lại được | F-ADM-05 | E3 |

### 4.4 Cộng tác (COL)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-COL-01 | P0 | Bảng trắng (tldraw) gắn với đồ vật `whiteboard`, con trỏ có tên và màu | 10 người vẽ cùng lúc, nét hiện ở máy khác ≤ 300 ms; mất mạng vẫn vẽ, có mạng lại tự hợp nhất không mất nét; mở lại hôm sau giữ nguyên | F-WLD-09 | D2 |
| F-COL-02 | P0 | Ghi chú rich text (Tiptap) gắn với `note_board` | Tự lưu (debounce 2 s, tối đa 10 s); sửa offline rồi đồng bộ | F-WLD-09 | D3 |
| F-COL-03 | P1 | Biên bản: sự kiện đang diễn ra tự mở một ghi chú làm biên bản, gắn vào sự kiện | Ghi chú tạo ≤ 5 s sau khi sự kiện bắt đầu (nếu chủ sự kiện bật) | F-CAL-01 | |
| F-COL-04 | P1 | Lịch sử: ai vào zone lúc nào, bao lâu; ảnh chụp bảng trắng khi tụ họp kết thúc | Có trong recap; chỉ thành viên xem | F-GAM-02 | D4 |
| F-COL-05 | P2 | Lịch sử phiên bản bảng trắng/ghi chú, khôi phục bản cũ | Giữ 30 bản gần nhất (đề xuất) | F-COL-01 | D6 |
| F-COL-06 | P2 | Timelapse bảng trắng (phương án rẻ của máy quay) | Dựng từ lịch sử Yjs, không ghi video | F-COL-05 | |

### 4.5 Chat (CHT)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-CHT-01 | P0 | Kênh xóm: mọi thành viên đang online | Tin tới mọi người ≤ 500 ms p95; cuộn ngược lịch sử 50 tin/trang | F-WLD-03 | D1 |
| F-CHT-02 | P0 | Kênh phòng (zone): người đang đứng trong zone theo vị trí server | Client không gửi `zoneId`; vào zone thấy 50 tin gần nhất trong 24 giờ; zone riêng tư: người không có quyền không đọc được lịch sử | F-WLD-05 | D1 |
| F-CHT-03 | P0 | Tin riêng (DM) giữa hai người, không phụ thuộc vị trí | Nhắn được khi người kia ở xóm khác; tôn trọng cài đặt "ai nhắn DM được" và chặn | F-ACC-06 | D1 |
| F-CHT-04 | P0 | Bong bóng tin xóm/phòng trên đầu avatar | Hiện 4 s; ẩn ở mức toàn cảnh; tắt được trong cài đặt tài khoản | F-ACC-04 | |
| F-CHT-05 | P1 | Gửi file trong chat, tự lưu vào tủ tài liệu thư mục "Từ chat" | Theo giới hạn F-FIL-01; DM: file lưu riêng cho hai người (đề xuất) | F-FIL-01 | |
| F-CHT-06 | P1 | Sửa/xoá tin của mình; Owner/Admin xoá tin người khác | Sửa trong 15 phút; tin xoá hiện "Tin đã bị xoá" | F-ADM-05 | |
| — | — | Đã bỏ: chat "người ở gần" | | | D1 (một phần) |

### 4.6 Tài liệu (FIL)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc |
|---|---|---|---|---|
| F-FIL-01 | P0 | Tủ tài liệu của xóm (có sẵn ở sảnh): thư mục, tải lên, tải xuống, tìm theo tên | Mọi thành viên xem và tải lên; 25 MB/file, 1 GB/xóm (cấp 3+: 3 GB); chỉ PDF, ảnh, docx/pptx/xlsx, txt/md, zip, kiểm cả đuôi và magic bytes; tủ không xoá/bán được | F-WLD-09 |
| F-FIL-02 | P0 | Kệ tài liệu của phòng: mua bằng quỹ (150 Xu), file riêng của zone, bước vào zone thanh bên tự hiện kệ | Thanh bên hiện ≤ 1 s sau khi vào zone, thu lại khi ra; ai vào được zone thì xem được; cấp 1: 20 file | F-ECO-04 |
| F-FIL-03 | P1 | Nâng kệ: cấp 2 (300 Xu) 60 file + ghim 3 file lên tường; cấp 3 (600 Xu) không giới hạn + chiếu PDF lên máy chiếu cùng xem trang | Mọi người trong zone thấy cùng trang ≤ 1 s khi người chiếu lật | F-FIL-02, F-MED-07 |
| F-FIL-04 | P0 | Xoá: người tải xoá file của mình, Owner/Admin xoá mọi file; xoá mềm 30 ngày | File xoá biến khỏi danh sách ngay; khôi phục được trong 30 ngày (Owner/Admin) | F-FIL-01 |
| F-FIL-05 | P1 | Báo cáo file; Owner/Admin ẩn ngay | 3 báo cáo từ 3 người khác nhau thì tự ẩn chờ xem (đề xuất) | F-ADM-05 |
| F-FIL-06 | P1 | Sprite kệ 4 trạng thái theo độ đầy | Đổi trạng thái ≤ 2 s sau khi thêm/xoá file | F-FIL-02 |
| F-FIL-07 | P2 | Quét virus sau khi tải lên (port `FileScanner`) | Không sửa luồng tải lên; file nhiễm tự ẩn | F-FIL-01 |

### 4.7 Lịch (CAL)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-CAL-01 | P1 | Tấm lịch có sẵn ở sảnh; tạo sự kiện: tên, giờ, loại (họp/làm việc/giải trí/khác), zone tổ chức, mô tả | Thời lượng 5 phút – 12 giờ; hiện trên lịch của mọi thành viên ≤ 2 s | F-WLD-09 | E4 |
| F-CAL-02 | P1 | Lặp lại (RRULE): hằng ngày, hằng tuần theo thứ, hằng tháng | Sửa "chỉ lần này" hoặc "cả chuỗi"; tối đa 52 lần | F-CAL-01 | |
| F-CAL-03 | P1 | Trả lời Tham gia / Có thể / Không; bình luận dưới sự kiện | Đếm trả lời cập nhật ≤ 2 s | F-CAL-01 | E4 |
| F-CAL-04 | P1 | Nhắc trước 10 phút với nút "Đi tới" | Gửi cho người trả lời Tham gia/Có thể đúng ±30 s; nút "Đi tới" gọi F-WLD-15 | F-NTF-01 | E4 |
| F-CAL-05 | P1 | Giữ chỗ zone: zone hiện "Đang có lịch: …"; sự kiện riêng (`invited`) thì chỉ người được mời vào | Không cho hai sự kiện giữ cùng zone chồng giờ; biển sự kiện thấy cả ở mức toàn cảnh | F-WLD-05 | |
| F-CAL-06 | P1 | Có mặt thật (từ `zone_visits`) và đúng giờ | Có mặt: ở zone ≥ min(10 phút, 50% thời lượng); đúng giờ: vào trong [−10, +5] phút quanh giờ bắt đầu | F-GAM-02 | |
| F-CAL-07 | P2 | Link `.ics` riêng cho mỗi user (một chiều) | Google/Apple Calendar đọc được; đổi link được (thu hồi link cũ) | F-CAL-01 | |
| F-CAL-08 | P2 | Khi sự kiện bắt đầu tự bật nhịp chung trong zone (tuỳ chọn của chủ sự kiện) | Nhịp bắt đầu đúng giờ ±5 s | F-FOC-03 | |

### 4.8 Tập trung (FOC)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-FOC-01 | P0 | Phiên tập trung độ dài tự do: bấm "Bắt đầu tập trung", avatar hiện biểu tượng, bấm dừng khi xong | Đồng hồ do server giữ; không đo phím/chuột, không bắt tab phải hiện; một phiên mỗi user tại một thời điểm | F-WLD-04 | (thay D5) |
| F-FOC-02 | P0 | Hỏi thăm "Vẫn đang tập trung chứ?" mỗi 60 phút | Trả lời bằng một phím hoặc từ thông báo đẩy; 10 phút không trả lời → phiên kết thúc ở lần xác nhận gần nhất, phần trước vẫn giữ | F-FOC-01 | |
| F-FOC-03 | P1 | Nhịp chung của phòng (25/5, 50/10): ai trong zone cũng bật, người vào thấy "Phòng đang theo nhịp 50/10, còn 23 phút" và chọn nhập | Mọi client lệch nhau ≤ 1 s; nhập giữa chừng thì vào chu kỳ đang chạy; giờ nghỉ tự mở mic cho người đã nhập (nếu bật cài đặt) | F-FOC-01 | D5 |
| F-FOC-04 | P1 | Nhịp cá nhân (tự do, 25/5, 50/10) | Giờ nghỉ không tính Xu | F-FOC-01 | |
| F-FOC-05 | P2 | Bảng giờ tập trung của tôi (theo ngày/tuần, chỉ so với chính mình) | Không có bảng xếp hạng toàn hệ thống | F-FOC-01 | |

### 4.9 Kinh tế (ECO)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc |
|---|---|---|---|---|
| F-ECO-01 | P0 | Ví Xu và XP; mọi thay đổi là một dòng sổ chỉ ghi thêm | Số dư dựng lại được từ `ledger_entries`; mỗi `idempotencyKey` chỉ ghi một lần | |
| F-ECO-02 | P0 | Thưởng Xu tự động theo bảng ở `02-domain.md §3`, hiệu ứng "+5 Xu" | Thưởng do worker tính từ `BusEvent`; client nhận `wallet:changed` ≤ 5 s sau sự kiện nguồn; trần ngày và giảm dần đúng như hàm trong `packages/core/src/rules/economy.ts` | F-ECO-01 |
| F-ECO-03 | P0 | Quỹ xóm: 20% mỗi lần thưởng tự vào quỹ; thành viên góp thêm Xu cá nhân | Góp tối thiểu 1 Xu; Xu cá nhân không chuyển cho người khác | F-ECO-01 |
| F-ECO-04 | P0 | Cửa hàng đồ của xóm: Owner/Admin mua từ quỹ món ≤ 500 Xu, đặt lên bản đồ | Bấm mua hai lần do lag chỉ trừ một lần; mua và tạo đồ vật trong cùng một transaction; mọi người thấy đồ mới ≤ 2 s | F-ECO-03 |
| F-ECO-05 | P0 | Bình chọn mua món > 500 Xu (và bắt đầu công trình): thành viên đề xuất, quá nửa đồng ý thì mua | Thời hạn 72 giờ; đóng sớm khi đủ hoặc không thể đủ; tài khoản < 3 ngày không bỏ phiếu | F-ECO-04 |
| F-ECO-06 | P0 | Sổ quỹ công khai cho thành viên | Mọi dòng cộng/trừ quỹ hiện với ai, lý do, lúc nào; khách không xem | F-ECO-03 |
| F-ECO-07 | P1 | Đồ mặc cho nhân vật mua bằng Xu cá nhân | Một lớp diện mạo; mua một lần dùng mãi | F-WLD-17 |
| F-ECO-08 | P1 | Cảm ơn: tặng 3 Xu cho người giúp mình (kèm file nếu có) | Chỉ khi hai người cùng ở một zone trong 5 phút gần nhất; nhận 10, cho 5 lượt/ngày, mỗi cặp 2 lần/ngày | F-ECO-02 |
| F-ECO-09 | P1 | Cất đồ vào kho của xóm, đặt lại sau; không bán lại | Đồ cất không chiếm ô đặt đồ | F-ECO-04 |

### 4.10 Gamification (GAM)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc |
|---|---|---|---|---|
| F-GAM-01 | P0 | Cấp xóm 1–4 theo tổng Xu từng góp (tiêu quỹ không tụt cấp), mỗi cấp mở ô đặt đồ và đặc quyền | Ngưỡng 0 / 1.500 / 5.000 / 12.000; lên cấp → thông báo cả xóm ≤ 5 s | F-ECO-03 |
| F-GAM-02 | P0 | Tụ họp: ≥ 3 thành viên cùng ở một zone ≥ 30 phút (làm gì cũng được) → +15 Xu mỗi người | Worker phát hiện từ `zone_visits` đúng như `detectGatherings`; tối đa 3 lần/ngày/người | F-WLD-05 |
| F-GAM-03 | P0 | Công trình: mở một khu bằng Xu + hỗn hợp đóng góp (giờ tập trung, ghi chú chung, tụ họp ≥ 4 người) | Thanh tiến độ cập nhật ≤ 5 s; đủ mọi mục → khu mở, pháo hoa | F-WLD-11, F-ECO-05 |
| F-GAM-04 | P1 | Chuỗi (solo) + phiếu nghỉ 1/tuần: ngày có ≥ 25 phút tập trung hoặc 1 tụ họp | +5 → +20 Xu theo độ dài; lỡ 1 ngày tự dùng phiếu | F-FOC-01 |
| F-GAM-05 | — | **Đã bỏ** (23/10/2026): chuỗi đôi và nhiệm vụ cặp. Nhiệm vụ cá nhân và nhiệm vụ cả xóm (F-GAM-08) thay thế | — | — |
| F-GAM-06 | P1 | Vườn: mỗi phiên tập trung ≥ 25 phút trồng một cây trong vườn của xóm | Cây héo chỉ khi tự dừng sớm hoặc lỡ hỏi thăm; rời tab không héo; cây héo được "tưới lại" bằng phiên ≥ 25 phút kế tiếp | F-FOC-01 |
| F-GAM-07 | P2 | Sao xóm 1–5 từ tiện ích + cảnh quan | Công thức `spaceStars`; 5 sao vào "Xóm đẹp tuần này" | F-ECO-04 |
| F-GAM-08 | P1 | Nhiệm vụ tuần (user, xóm): ví dụ "cả xóm 20 giờ tập trung", "3 sự kiện có ≥ 5 người" | 50–300 Xu; tiến độ hiện ≤ 5 s | F-ECO-02 |
| F-GAM-09 | P1 | Bảng danh vọng (250 Xu): ai được cảm ơn nhiều, ai tổ chức sự kiện tuần này | **Không** xếp hạng theo giờ tập trung | F-ECO-04 |
| F-GAM-10 | P1 | Radio lofi (120 Xu): nhạc nền đồng bộ, đứng gần nghe to hơn | Mọi client lệch ≤ 1 s; tắt được trong cài đặt thiết bị (âm lượng) | F-ECO-04 |
| F-GAM-11 | P2 | Linh vật (mèo, 400 Xu): vui khi xóm đông, ngủ khi vắng | Tâm trạng theo số người online; không bao giờ "chết" | F-ECO-04 |
| F-GAM-12 | P2 | Sổ lưu bút: khách ghé xóm công khai để lại lời nhắn | Chủ xóm nhận thông báo; Owner/Admin xoá được; 1 lời nhắn/khách/ngày (đề xuất) | F-SOC-08 |
| F-GAM-13 | P2 | Xóm Wrapped cuối kỳ: tổng giờ, bạn sinh hoạt cùng nhiều nhất, món đầu tiên nhóm mua | Thẻ chia sẻ F-SOC-06 | F-SOC-06 |
| — | — | Đã bỏ: Boss mùa thi, Đoàn tàu, Bức tường pixel, Pomodoro làm đơn vị tính thưởng | | |

### 4.11 Quản lý xóm (ADM)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-ADM-01 | P0 | Tạo xóm từ mẫu (văn phòng, lớp học, quán cà phê…); visibility công khai/không liệt kê/riêng tư | Tạo xong vào được ≤ 10 s; xóm có sẵn sảnh, tủ tài liệu, tấm lịch, bảng trắng | 12-world | E1 |
| F-ADM-02 | P0 | Vai trò owner/admin/member/guest. Quyền vào từng zone (`zone_access`, zone `private`): hoãn, chưa làm giai đoạn này (chủ dự án chốt 23/10/2026, xem `_decisions.md`); mọi zone `open` với mọi thành viên | Đúng ma trận `02-domain.md §2` (vai trò) | | E2 |
| F-ADM-03 | P0 | Lời mời: link/mã, hạn dùng, số lượt; chính sách vào xóm `joinPolicy` (tự vào hoặc phải duyệt, 02 §2.3); luồng xin/duyệt thiết kế riêng, chưa cài | Mặc định 7 ngày, 100 lượt (đề xuất); thu hồi có hiệu lực ngay | F-ADM-02 | E1 |
| F-ADM-04 | P1 | Cài đặt zone: mode, tên (F-WLD-06); `privacy` hoãn, chưa làm giai đoạn này (chủ dự án chốt 23/10/2026, xem `_decisions.md`) | Chỉ Owner/Admin | F-WLD-06 | |
| F-ADM-05 | P1 | Kiểm duyệt: mời ra, chặn khỏi xóm, tắt mic, xoá tin, ẩn file, xem báo cáo | Bị mời ra: rời xóm ≤ 2 s, vào lại được nếu còn lời mời; bị chặn: không vào lại được | F-ADM-02 | E3 |
| F-ADM-06 | P2 | Thống kê xóm: số người online theo giờ, tổng giờ tập trung, số tụ họp, Xu vào/ra quỹ | Chỉ Owner/Admin; số liệu trễ ≤ 1 giờ | | E5 |
| F-ADM-07 | P2 | Đổi mẫu xóm (giữ đồ vật đã mua vào kho) | Chỉ Owner; đồ không đặt được ở mẫu mới thì vào kho | F-ECO-09 | |
| F-ADM-08 | P1 | Chuyển quyền chủ xóm, xoá xóm | Chỉ Owner; xoá xóm cần gõ lại tên | | |

### 4.12 Thông báo (NTF)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-NTF-01 | P1 | Thông báo trong app realtime: theo dõi, bình luận, lời mời, sự kiện sắp bắt đầu, xin vào, lên cấp xóm, bình chọn | Hiện ≤ 2 s; đánh dấu đã đọc; trang `/notifications` | F-ACC-07 | A6 |
| F-NTF-02 | P1 | Thông báo đẩy (Web Push): nhắc sự kiện, hỏi thăm, DM, xin vào | Chỉ khi user cho phép; trả lời hỏi thăm ngay từ thông báo | F-NTF-01 | |
| F-NTF-03 | P2 | Email tóm tắt (sự kiện ngày mai, tuần của xóm) | Tắt được theo loại; có link huỷ đăng ký | F-NTF-01 | |

### 4.13 Tài khoản và cài đặt (ACC)

| Mã | Ưu tiên | Tính năng | Tiêu chí nghiệm thu | Phụ thuộc | Mã cũ |
|---|---|---|---|---|---|
| F-ACC-01 | P0 | Đăng ký/đăng nhập bằng Google hoặc email (magic link); Turnstile khi đăng ký | Access token 15 phút, refresh token cookie httpOnly; lần đầu vào thì tạo nhân vật và hồ sơ ngắn | | A1 |
| F-ACC-02 | P0 | Vào thử với tư cách khách (xóm công khai) | Khách không có ví, không kiếm Xu; giữ được tối đa 24 giờ (đề xuất) | F-ACC-01 | |
| F-ACC-03 | P0 | **Cài đặt tài khoản** (`UserSettings`, server): giao diện, ngôn ngữ, múi giờ | Đổi trên máy A, máy B thấy ≤ 5 s (hoặc lần tải sau); chỉ lưu phần đã đổi so với mặc định | F-ACC-01 | |
| F-ACC-04 | P1 | Cài đặt hiển thị: bong bóng chat, tên ở mức zoom vừa, giảm chuyển động | Theo tài khoản | F-ACC-03 | |
| F-ACC-05 | P0 | Trạng thái: online/away/busy tự đặt; "busy" tắt thông báo đẩy trừ nhắc sự kiện | `away` tự động sau 10 phút, không ảnh hưởng thưởng | F-WLD-04 | |
| F-ACC-06 | P1 | Riêng tư: ai nhắn DM được, ai thấy mình online/đang ở đâu, hiện "đang tập trung", hiện trong recap | Áp dụng ở server (không chỉ ẩn trên UI) | F-ACC-03 | |
| F-ACC-07 | P1 | Thông báo theo loại × kênh (trong app, đẩy, email) | Ma trận ở `02-domain.md §6` | F-NTF-01 | |
| F-ACC-08 | P1 | **Cài đặt trong xóm** (`MemberSettings`, server): tắt thông báo xóm này, tắt thông báo chat xóm, ghim xóm | Theo từng xóm; ghim tối đa 5 xóm (đề xuất) | F-ACC-07 | |
| F-ACC-09 | P0 | **Cài đặt thiết bị** (`DeviceSettings`, chỉ trình duyệt): camera, mic, loa, lật hình, làm mờ nền, chất lượng, âm lượng, zoom, bố cục panel | Không gửi lên server; trình duyệt khác bắt đầu từ mặc định | F-MED-03 | |
| F-ACC-10 | P1 | Tập trung: nhịp mặc định, trả lời hỏi thăm qua thông báo đẩy, tự mở mic giờ nghỉ | Theo tài khoản | F-FOC-03 | |
| F-ACC-11 | P0 | Xoá tài khoản và toàn bộ dữ liệu; tải dữ liệu của tôi | Chờ 14 ngày (đăng nhập lại là huỷ), rồi xoá cứng; xem `02-domain.md §5` | | (PRD v1 §08) |

### 4.14 Tổng hợp

| Nhóm | P0 | P1 | P2 | Cộng |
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
| **Cộng** | **51** | **47** | **17** | **115** |

### 4.15 Phạm vi bản đầu (v1) và các bản sau

Chủ dự án chốt 24/10/2026 (xem `_decisions.md`): làm vòng cốt lõi để sớm thấy hình hài sản phẩm, tính năng chuyên sâu của từng mảng để các bản sau. Quy tắc §4 giữ nguyên: "tối thiểu" nghĩa là ít tính năng hơn, không phải hành vi khác spec; mỗi tính năng đã vào v1 làm đủ theo tiêu chí nghiệm thu của nó.

**Vòng cốt lõi của v1**: vào xóm, đi lại và thấy nhau, nói chuyện (chat, gần nhau thì nghe), cùng làm (bảng trắng, tài liệu, tập trung). Chưa có Xu, quỹ, cửa hàng, cấp xóm.

| Mảng | Thuộc v1 (27 P0) | P0 để bản sau (24) |
|---|---|---|
| ACC | 01, 03, 05, 09 | 02 khách vào thử, 11 xoá tài khoản (làm trước khi mở công khai) |
| SOC | 01 | 02, 03, 04 (theo dõi, bài đăng, bảng tin) |
| ADM | 01, 02, 03 | — |
| WLD | 01, 02, 03, 04, 05, 09, 17 | 06 đặt tên phòng, 07 khoá phòng, 08 xin vào, 10 ba mức zoom, 11 khu mở dần |
| MED | 01, 02, 03 | 04 làm mờ nền, 06 chất lượng, 12 tắt mic người khác |
| COL | 01 bảng trắng | 02 ghi chú |
| CHT | 01, 02, 03, 04 | — |
| FIL | 01 tủ tài liệu, 04 xoá | 02 kệ phòng |
| FOC | 01, 02 | — |
| ECO | — | 01–06 (ví, thưởng, quỹ, cửa hàng, bình chọn, sổ quỹ) |
| GAM | — | 01 cấp xóm, 02 tụ họp, 03 công trình |

- **Không có kinh tế ở v1**: phiên tập trung (F-FOC-01) vẫn chạy nhưng chưa tính Xu; các tiêu chí nghiệm thu nhắc tới Xu, quỹ, thưởng chỉ áp dụng khi bản sau làm ECO/GAM.
- **Mọi P1 và P2 mặc nhiên thuộc bản sau**, trừ phần đã làm xong và giữ nguyên trong code.
- Phần đã làm rồi mà thuộc bản sau (ví và sổ cái, theo dõi và bảng tin, đồ thuần luật trong `packages/core`, kiểm duyệt, luồng xin/duyệt tham gia ở contract…) **giữ nguyên**, chưa nối vào giao diện v1.

## 5. Yêu cầu phi chức năng

| Nhóm | Yêu cầu |
|---|---|
| Hiệu năng | 60 FPS với 50 avatar; tải space < 5 s; p95 vị trí < 150 ms; tick 15 Hz; video ≤ 12 luồng nhận; REST p95 < 300 ms (bảng tin < 500 ms); tin chat p95 < 500 ms |
| Quy mô | 50 người/space, 200 đồng thời (đo bằng k6 với 200 bot); giai đoạn 2 (> 150–200 người/space) theo `03-architecture.md §9` |
| Bảo mật | JWT EdDSA 15 phút, refresh cookie httpOnly; zod kiểm mọi payload; server chặn đi quá tốc độ; token LiveKit theo room, 1 giờ; rate limit theo IP và user; file phục vụ từ `files.xom.app`; Turnstile khi đăng ký |
| Riêng tư | Xử lý video trên máy; không ghi hình trừ máy quay khi mọi người đồng ý; đo tập trung tự bật, chỉ lưu số giây; xóm riêng tư không hiện ở tìm kiếm; không đo phím/chuột; xoá được tài khoản |
| Ổn định | Uptime ≥ 99% trong beta; sao lưu Postgres hằng ngày, giữ 7 bản; rớt mạng tự nối lại ≤ 10 s; thưởng không mất khi worker khởi động lại (consumer group + idempotency) |
| Trình duyệt | Chrome, Edge, Firefox, Safari bản mới nhất trên desktop; WebGL bắt buộc. Điện thoại: bảng tin, chat, lịch, voice (không bắt buộc bản đồ đầy đủ) |
| Truy cập | Điều khiển bản đồ hoàn toàn bằng bàn phím; mọi nút có nhãn; tương phản WCAG AA; tôn trọng `prefers-reduced-motion` và cài đặt "giảm chuyển động"; thông tin trạng thái không chỉ dựa vào màu |
| Ngôn ngữ | Giao diện tiếng Việt có dấu; khung i18n sẵn cho tiếng Anh (P2) |
| Quan sát | Log JSON chung trường (`service`, `traceId`, `userId`); Sentry; bảng điều khiển kinh tế (Xu vào/ra mỗi ngày) |

## 6. Ngoài phạm vi

- Ứng dụng native, 3D/VR, tự viết SFU.
- Thanh toán tiền thật, mua Xu bằng tiền, chuyển Xu giữa người với người.
- Bảng xếp hạng cá nhân toàn hệ thống; xếp hạng theo giờ tập trung.
- Đo thao tác bàn phím/chuột hay bắt tab phải hiện để chấm thưởng.
- Đồng bộ hai chiều với Google/Apple Calendar (chỉ `.ics` một chiều).
- Đã bỏ: Boss mùa thi, Đoàn tàu, Bức tường pixel, chat người ở gần, Pomodoro làm đơn vị tính.

## 7. Lộ trình (14 tuần, 7 sprint)

> Bảng dưới là lộ trình gốc. Từ 24/10/2026 thứ tự làm theo §4.15: hoàn thành v1 trước, các tính năng ECO, GAM và phần chuyên sâu còn lại của S2–S5 làm ở các bản sau, chưa gắn lịch.

| Sprint | Tuần | Mục tiêu | Tính năng |
|---|---|---|---|
| S0 · Nền móng | 1–2 | Monorepo Bun, Railway + Cloudflare + LiveKit Cloud, contract đầu tiên, map Tiled đầu tiên trong Phaser 4, thử tldraw + Yjs | (hạ tầng), F-WLD-01 (nguyên mẫu) |
| S1 · Đi lại được | 3–4 | Đăng nhập, hồ sơ, tạo xóm, đi lại cùng nhau | F-ACC-01, F-ACC-03, F-ACC-09, F-SOC-01, F-ADM-01, F-WLD-01, 02, 03, 04, 17, F-MED-03 |
| S2 · Gặp nhau | 5–6 | Lại gần, zone, khoá phòng, chat; k6 cho world | F-MED-01, 02, 04, 06, 12, F-WLD-05, 06, 07, 08, 10, F-CHT-01, 02, 03, 04, F-ADM-02, 03 → **M1 (alpha nội bộ)** |
| S3 · Làm cùng nhau + kinh tế lõi | 7–8 | Bảng trắng, ghi chú, tủ tài liệu, phiên tập trung, ví/sổ, thưởng, cửa hàng | F-COL-01, 02, F-WLD-09, F-FIL-01, 02, 04, F-FOC-01, 02, F-ECO-01–06, F-GAM-02 |
| S4 · Xây chung + mạng xã hội | 9–10 | Cấp xóm, khu, công trình, bảng tin | F-GAM-01, 03, F-WLD-11, F-SOC-02, 03, 04, F-ACC-02, 05, F-ACC-11 → **M2 (beta)**: xong toàn bộ P0 |
| S5 · Beta, cân bằng | 11–12 | Lịch, nhịp chung, chuỗi, vườn, đồ chức năng, thông báo; đo Xu thực tế, chỉnh giá | F-CAL-01–06, F-FOC-03, 04, F-GAM-04, 05, 06, 08, 09, 10, F-MED-05, 07, F-NTF-01, 02, F-SOC-05, 10, 11, F-ADM-04, 05, 08, F-CHT-05, 06, F-FIL-03, 05, 06, F-ACC-04, 06, 07, 08, 10, F-ECO-07, 08, 09, F-WLD-12, 13, 14, 15, F-COL-03, 04 |
| S6 · Hoàn thiện | 13–14 | P1 còn lại, P2 nếu còn thời gian, load test 200 người, demo | P2: F-SOC-06, 07, F-GAM-07, 11, 12, 13, F-MED-08–11, F-CAL-07, 08, F-COL-05, 06, F-ADM-06, 07, F-SOC-08, 09, F-WLD-16, F-FOC-05, F-NTF-03, F-FIL-07 → **M3** |

Thiếu thời gian: cắt P2 trước, rồi P1 của S5 theo thứ tự ngược bảng; giữ nguyên toàn bộ P0.

## 8. Để sau: mở rộng mạng xã hội ra người ngoài xóm

**Thứ tự đã chốt (18/10/2026):** làm trọn trải nghiệm của thành viên **trong** một xóm trước (thế giới, gặp nhau, làm cùng nhau, xây chung, bảng tin trong xóm, recap, F-SOC-11). Mọi thứ đưa xóm ra người ngoài làm sau M2, khi đã có xóm thật dùng thường xuyên. Luôn theo nguyên tắc `02-domain.md` §5.1: không có gì tự lộ ra ngoài.

| Việc | Đã có mã | Ghi chú |
|---|---|---|
| Nút chọn người xem khi đăng (`public` · `followers` · `friends`) | F-SOC-03 | Schema và API đã có `audience`; chỉ thiếu giao diện |
| Theo dõi xóm khi không phải thành viên; bài `public` của xóm lên bảng tin người theo dõi | F-SOC-02 | Bảng `follows` đã có `target_kind = space` |
| Thẻ chia sẻ ảnh ra mạng ngoài | F-SOC-06 | |
| Tìm kiếm người và xóm công khai | F-SOC-07 | |
| Khám phá xóm công khai; xếp theo độ "đang sống" (người đang tụ họp + tụ họp 7 ngày, giảm dần theo thời gian), không theo số thành viên | F-SOC-08 | Đề xuất cách xếp |
| Gợi ý theo dõi dựa trên thời gian từng ở cùng phòng + bạn chung, chỉ người cùng xóm | F-SOC-09 | Đề xuất cách tính: `docs/mang-xa-hoi.html` |
| Sổ lưu bút cho khách ghé xóm công khai | F-GAM-12 | |
| "Mở cửa": chủ xóm bật trong một khung giờ, người theo dõi được ghé với vai trò khách | chưa | Đề xuất |
| Xóm kết nghĩa: cửa nối hai xóm trên bản đồ, sự kiện chung | chưa | Đề xuất |
| "Thời gian bên nhau": tổng giờ hai người ở cùng phòng, chỉ hai người thấy, chia sẻ khi cả hai đồng ý | chưa | Đề xuất; cần tên trong glossary |
| Lời cảm ơn kèm câu, hiện trên hồ sơ | chưa | Đề xuất |

## Lịch sử thay đổi

| Phiên bản | Ngày | Thay đổi |
|---|---|---|
| 0.1 | 17/10/2026 | Bản đầu, gộp PRD v1, PRD v2 và `_decisions.md` |
| 0.2 | 18/10/2026 | Ưu tiên trải nghiệm trong xóm: bảng tin gồm xóm mình là thành viên, F-SOC-11 "Đang có người" (chỉ thành viên), recap ghi "cùng với"; F-SOC-06/07/08 xuống P2; thêm §8 "Để sau: mở rộng ra người ngoài" |
| 0.3 | 20/10/2026 | F-SOC-01: `handle` 3–30 ký tự, khớp `06-data.md` (chủ dự án duyệt, xem `_decisions.md`) |
| 0.4 | 24/10/2026 | Thêm §4.15 phạm vi bản đầu (v1): 27 trong 51 P0; kinh tế (ECO, GAM) và phần chuyên sâu để bản sau (chủ dự án duyệt, xem `_decisions.md`) |
| 0.5 | 02/12/2026 | F-WLD-17: nhân vật ghép ba lớp `body`, `outfit`, `hair` thay cho tám lớp (chủ dự án duyệt, xem `_decisions.md`) |
