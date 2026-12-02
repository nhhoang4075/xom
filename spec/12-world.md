# 12 · Thế giới: phong cách, tile, quy ước Tiled, mẫu xóm

> Phạm vi: mọi thứ vẽ trong canvas Phaser (bản đồ, đồ vật, chỉ báo trên bản đồ). Giao diện React nằm trên canvas thuộc `10-ui.md`; nhân vật thuộc `13-avatar.md`.
> Tên gọi theo `00-glossary.md`. Số liệu ghi "(đề xuất)" là mặc định hợp lý, chỉnh sau khi vẽ map đầu tiên.
> Bản xem trước tương tác: `design/world-preview.html` (mở thẳng trong trình duyệt, không cần mạng).
> **Trạng thái (04/11/2026):** spec thế giới này viết lúc chưa có asset thật nên là bản nháp, không phải chân lý. Chỗ nào lệch với asset và dữ liệu thật thì xem `_decisions.md` (mục "Trạng thái của spec thế giới" và "Va chạm và vùng tương tác của thế giới"), nơi ghi các điều đã đổi.

## 1. Hướng nghệ thuật: phương án và khuyến nghị

### 1.1 Ràng buộc

| Ràng buộc | Nguồn | Hệ quả cho art |
|---|---|---|
| Góc nhìn 3/4 (top-down oblique), lưới orthogonal | `_decisions.md` | Đồ vật có mặt trên + mặt trước; không isometric |
| `TilemapGPULayer` chỉ orthogonal, **một tileset mỗi layer** | `docs/stack/phaser-tiled.html` | Gom tile theo mục đích thành ít tileset lớn |
| 1 ô = 32 px toạ độ thế giới | glossary §1 | Toạ độ server và Tiled luôn tính theo 32 |
| 3 mức zoom: gần ≥ 24 px/ô, vừa 16–24, toàn cảnh < 16 | `_decisions.md`, `ZOOM_LEVELS` | Art phải đọc được ở 24 px/ô và chịu được thu nhỏ |
| 60 FPS với 50 avatar trên laptop tầm trung | PRD v1 | Ghép sẵn texture nhân vật, ít draw call |
| Nhóm 5 người, không ai là hoạ sĩ chuyên | PRD v1 | Phải có asset sẵn; phần tự vẽ phải nhỏ và dễ |
| UI hiện đại tối giản (tham khảo cap.so) | `_decisions.md` | Thế giới cần tông dịu, không chói, để UI nổi trên |

### 1.2 Ba phương án

| | A. Pixel art LimeZu (Modern Interiors + Exteriors) | B. Pixel art LPC (Liberated Pixel Cup) | C. Vẽ phẳng (vector) tự làm |
|---|---|---|---|
| Phong cách | Pixel art hiện đại, 3/4, nội thất văn phòng, nhà, trường, quán cà phê | Pixel art 3/4 ~60°, chủ đề fantasy/trung cổ | Hình phẳng, bo tròn, giống Gather mới / minh hoạ web |
| Kích thước | Có bản 16, 32, 48 px/ô; nhân vật 1×2 ô (16×32, 32×64) | Ô 32 px; nhân vật khung 64×64 | Tự chọn |
| Nhân vật ghép lớp | Có bộ Character Generator (bản trả phí); cần kiểm tra file lớp rời khi mua | Rất mạnh: Universal LPC Generator, hàng trăm lớp, đủ 4 hướng | Phải tự vẽ hết |
| Đồ hiện đại (bàn làm việc, máy chiếu, bảng trắng, tủ hồ sơ) | Rất nhiều, đúng ngữ cảnh Xóm | Ít, phải tự vẽ | Tự vẽ |
| License | Bản đầy đủ: dùng thương mại và phi thương mại, **được sửa**, **cấm bán lại hoặc phân phối asset**, **bắt buộc ghi công** LimeZu. Giá tối thiểu 1,5 USD (Interiors), 2,5 USD lúc giảm giá (Exteriors) | Trộn CC-BY-SA 3.0/4.0, GPL 3, CC-BY, OGA-BY, CC0 tuỳ từng lớp. Phải ghi công **mọi** tác giả (file CREDITS.csv); phần CC-BY-SA/GPL buộc tác phẩm phái sinh dùng cùng license | Của nhóm, tự do |
| Rủi ro license | Repo công khai không được chứa file gốc (là "phân phối") | Lây license share-alike sang art nhóm sửa; danh sách ghi công dài; khó dùng nếu sau này đóng mã | Không |
| Hợp UI tối giản | Khá; cần hạ bão hoà nhẹ (mục 2.3) | Kém: tông đất, cổ điển | Rất hợp |
| Zoom toàn cảnh | Pixel art thu nhỏ hơi rung ở zoom lẻ; chấp nhận vì ở toàn cảnh avatar thành chấm | Như A | Mượt ở mọi zoom (vẽ ở độ phân giải cao) |
| Nhóm tự vẽ thêm | Dễ: vẽ ở 16 px/ô bằng Aseprite/LibreSprite, bắt chước bảng màu sẵn | Dễ vừa (khung 64×64 nhiều chi tiết hơn) | Khó: cần người có tay vẽ, giữ đồng bộ nét khó |
| Công sức tới bản demo | Thấp | Trung bình (thiếu đồ hiện đại) | Cao nhất |

### 1.3 Khuyến nghị (đề xuất): phương án A, pixel art "nét 16, hiển thị 32"

- **Pixel art**, nét vẽ ở **16 px/ô**, xuất phóng to ×2 (nearest) thành **32 px/ô** cho Phaser. Toạ độ thế giới giữ 32 px/ô như glossary.
  - Nhóm vẽ ít điểm ảnh hơn 4 lần, khớp bản 16 px của LimeZu; build phóng ×2 nên mọi asset có cùng "kích thước điểm ảnh" (2×2 px màn hình ở zoom 1).
  - Dùng bản 32×32 của LimeZu trực tiếp nếu đó là bản ×2 của bản 16 (kiểm tra khi mua); nếu là bản vẽ lại, chọn **một** bản và giữ nhất quán.
- **Tileset và đồ vật**: LimeZu Modern Interiors + Modern Exteriors (mua bản đầy đủ, mỗi người cần sửa asset có quyền truy cập kho riêng).
- **Nhân vật**: dùng bộ lớp của Character Generator LimeZu đã sửa trong Sprite Lab: ba lớp `body`, `outfit`, `hair`, 4 hướng, vẽ sẵn màu (`13-avatar.md`, khung 16×32 nét); lớp thiếu thì nhóm tự vẽ theo cùng bố cục. Không trộn LPC vào cùng màn hình (tỉ lệ và độ phân giải khác).
- Kenney (CC0) dùng cho **biểu tượng UI trong thế giới** (ổ khoá, loa, máy quay) nếu cần, không bắt buộc ghi công.
- Lý do chọn A thay vì C: đủ đồ hiện đại ngay, rẻ, nhóm tự vẽ thêm được, đúng góc 3/4. Lý do không chọn B: chủ đề fantasy, license share-alike lây sang phần nhóm sửa.

**Điều kiện license phải giữ (A)**:

| Việc | Cách làm |
|---|---|
| Không phân phối asset gốc | File LimeZu gốc và tileset đã ghép nằm ở `assets-private/` (gitignore) hoặc repo riêng tư; build đẩy lên R2. **Không** commit vào repo công khai |
| Ghi công | Trang "Ghi công" trong app (đường dẫn do `11-screens.md` chốt) và `ASSETS-CREDITS.md` ở gốc repo: "Tileset và nhân vật: LimeZu (https://limezu.itch.io/)" |
| Sửa asset | Được phép. Asset nhóm tự vẽ dựa trên LimeZu vẫn để ở `assets-private/` |
| Không bán asset | Xu không mua bằng tiền thật nên không phát sinh |
| Ghi công Kenney | Không bắt buộc; vẫn ghi để minh bạch |

Nguồn đã đọc (17/10/2026):
- LimeZu Modern Interiors: https://limezu.itch.io/moderninteriors ("Edit and use the asset in any commercial or non commercial project", không được "Resell or distribute the asset to others", "Credits required"; bản 16×16, 32×32, 48×48; bản đầy đủ kèm Character Generator).
- LimeZu Modern Exteriors: https://limezu.itch.io/modernexteriors (cùng điều khoản, 3 kích thước).
- LimeZu nói nhân vật dựng trên khung 1×2 ô (16×32, 32×64, 48×96): https://itch.io/profile/limezu và bình luận trên trang pack.
- LPC Style Guide: https://lpc.opengameart.org/static/LPC-Style-Guide/build/styleguide.html (ô 32, góc ~60°, nhân vật 32×48 trong khung 64, CC-BY-SA 3.0 + GPL 3).
- Universal LPC Spritesheet Character Generator: https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator (CC0/CC-BY/CC-BY-SA/OGA-BY/GPL theo từng asset, phải ghi công mọi tác giả trừ CC0, CC-BY-SA và GPL buộc phái sinh cùng license).
- Kenney: https://kenney.nl/support (CC0, dùng thương mại, không bắt buộc ghi công, không dùng logo Kenney).

## 2. Phong cách hình

### 2.1 Góc nhìn và phối cảnh

| Quy tắc | Giá trị |
|---|---|
| Góc | 3/4 từ trên xuống: thấy mặt trên và mặt trước; không thấy mặt bên trái/phải của đồ (trừ đồ tròn) |
| Lưới | Orthogonal, ô vuông 32 px thế giới (16 px nét) |
| Mặt trước đồ vật | Cao bằng chiều cao thật quy theo nhân vật: bàn 1 ô; kệ, tủ cao 2 ô; cây lớn 3 ô; ghế 1 ô |
| Footprint | Phần chạm sàn (ô bị chiếm). Hình vẽ trồi lên trên footprint, không tràn xuống dưới. **Chỉ dùng cho bắt dính và luật đặt đồ (§7.3); không phải hình va chạm** (xem §4.3a) |
| Tường phía bắc (trên) | 1 hàng **gờ** (mặt trên tường, màu đậm) + **2 hàng mặt tường** (giấy dán tường/sơn) là hình vẽ mặc định; chỗ cần (sự kiện, hành lang) vẽ cao hơn. **Va chạm bám chân tường như đã vẽ**, không ràng buộc số hàng |
| Tường trái/phải | Chỉ thấy gờ, dày 1 ô |
| Tường phía nam (dưới) | Chỉ thấy gờ 1 ô; phần vượt lên đầu nhân vật (nếu có) vẽ ở layer `over` |
| Tường ngăn giữa hai phòng theo chiều ngang | Như tường bắc: gờ 1 + mặt 2, mặt quay xuống phòng phía dưới |
| Cửa trên tường ngang | Rộng **2 ô** (tối thiểu 1), xuyên cả 3 hàng; khung trên (lanh tô) ở hàng gờ, vẽ ở layer `over` để nhân vật đi qua bị che đầu |
| Cửa trên tường dọc | Khoảng hở 2 ô trong gờ |
| Đồ treo tường | Bảng trắng, lịch, tranh, màn máy chiếu, bảng danh vọng gắn vào **mặt tường bắc** (2 hàng mặt), không có footprint sàn |

### 2.2 Ánh sáng, bóng, viền

| Mục | Quy tắc |
|---|---|
| Nguồn sáng | Cố định từ trên-trái. Mặt trên sáng nhất, mặt trước tối hơn 1 bậc, cạnh phải tối hơn 1 bậc nữa |
| Bóng đổ | Elip mềm dưới chân nhân vật và đồ đứng tự do, màu `#1d1a24` alpha 22% (đề xuất). Không đổ bóng theo hướng |
| Viền | Tile và đồ: viền là màu đậm hơn của chính mảng (không viền đen). Nhân vật: viền gần đen `#2a2433` để nổi trên nền |
| Ánh sáng động | Không có ở v1. Ngày/đêm để sau (có thể dùng filter màu camera) |
| Dithering | Không dùng hoặc rất ít |

### 2.3 Bảng màu thế giới (đề xuất)

Thế giới dịu và hơi trung tính để UI (nền tối/sáng tối giản) nổi lên; màu bão hoà để dành cho chỉ báo (khoá, đang họp, có lịch).

| Vai trò | Màu gợi ý | Ghi chú |
|---|---|---|
| Sàn gỗ (sảnh) | `#c9a77c` / sẫm `#a8845c` | Ấm, độ bão hoà thấp |
| Sàn thảm (phòng họp) | `#8e9bb5` / `#7a87a1` | Xanh xám |
| Sàn gạch (phòng làm việc) | `#d9d4cb` / `#c4bdb1` | Xám kem |
| Mặt tường | `#ece6dc` | Trắng ngà |
| Gờ tường | `#5b5566` | Tím xám đậm |
| Gỗ đồ đạc | `#9c6b43` / `#7d5232` | |
| Cây xanh | `#6f9e6a` / `#4f7d55` | Không chói |
| Chỉ báo khoá | `#B04520` (token `lock`, tối `#EE9F80`) | Đất nung, lấy từ `10-ui.md`; đỏ dành cho bận, lỗi, REC |
| Chỉ báo đang họp, có lịch | `#3D53D3` (token `accent`, tối `#7489F1`) | Màu nhấn của `10-ui.md` |

- Nếu asset LimeZu trông quá rực cạnh UI, dùng filter ColorMatrix của camera Phaser 4 giảm bão hoà ~10% (đề xuất, đo FPS trước khi bật).
- Biểu tượng và chữ trên bản đồ (tên, ổ khoá, "🎥 4") dùng font và token của UI, **không** pixel art, để đọc rõ ở mọi zoom.

### 2.4 Mức chi tiết

- Tile 16 px nét: tối đa 3–4 sắc mỗi vật liệu, không vẽ vân chi tiết từng điểm.
- Đồ vật có chức năng (bảng trắng, kệ, lịch, máy chiếu) phải nhận ra được ở 24 px/ô: hình khối rõ, màu nhấn riêng.
- Đồ trang trí có thể chi tiết hơn vì không cần nhận ra ở xa.

## 3. Kích thước, lưới, bắt dính

| Mục | Giá trị | Ghi chú |
|---|---|---|
| Ô (thế giới) | 32 × 32 px | glossary |
| Ô (nét vẽ) | 16 × 16 px, build phóng ×2 nearest | (đề xuất) |
| Khung nhân vật | 32 × 64 px thế giới (16 × 32 nét), 1 × 2 ô | Chi tiết ở `13-avatar.md` |
| Chiều cao nhìn thấy của nhân vật | ~54 px (~1,7 ô), đầu to (~2,7 đầu) | |
| Hộp va chạm nhân vật | 26 × 14 px ở chân, tâm dưới khung | Chủ dự án đổi từ 28 sang 26 ngày 03/12/2026 (trước đó chốt 30/11/2026 sau khi thử bằng thanh kéo trong prototype: 20 × 12 làm nhân vật lấn vào hình đồ và bị che ngang; 32 bằng đúng bề ngang nhân vật. Xem `_decisions.md` |
| Va chạm giữa nhân vật | Không: đi xuyên nhau | `_decisions.md` 04/11/2026 |
| Lọt khe | Lấn tối đa 6 px vào mép vật chắn thì tự đẩy nhẹ cho lọt | Tránh kẹt ở khung cửa và góc đồ vật |
| Vị trí avatar `x, y` | Điểm giữa chân (đáy khung) | Server, Tiled và Phaser cùng quy ước (đề xuất; khớp `04-realtime.md`) |
| Kích thước map mẫu | 50–80 × 35–50 ô kể cả mọi area | Vừa toàn cảnh trên laptop ở ~10–14 px/ô |
| Bắt dính đồ vật | Theo ô; góc trái-dưới footprint là `tx, ty` | |
| Bắt dính object Tiled | Bật Snap to Grid; zone và cửa theo cạnh ô | Polygon zone cho phép, đỉnh nằm trên giao lưới |

### 3.1 Zoom và hiển thị pixel art

| Mức | `ZoomLevel` | px/ô | Zoom camera (preset) |
|---|---|---|---|
| Gần | `near` | ≥ 24 | 2 · 1,5 · 1 · 0,75 |
| Vừa | `mid` | 16 – < 24 | 0,625 · 0,5 |
| Toàn cảnh | `far` | < 16 | 0,375 · 0,25 · vừa khít bản đồ |

- Cấu hình Phaser: `pixelArt: true` (lọc nearest), `roundPixels: true` (Phaser 4 mặc định tắt). Camera `startFollow(avatar, true)`.
- Cuộn chuột/chụm ngón nhảy theo preset, không zoom liên tục, để tránh rung ở zoom lẻ. Mức `near` mặc định là 1 (32 px/ô); màn hình nhỏ hơn 480 px dùng 0,75.
- Tileset build có viền nhân bản 1 px (extrude) để không lộ đường kẻ ở layer thường; `TilemapGPULayer` tự xử lý.

## 4. Quy ước Tiled (contract cho người vẽ map)

### 4.1 File và thư mục

| Thứ | Đường dẫn (đề xuất) | Quy tắc |
|---|---|---|
| Map gốc | `assets-private/maps/<template-kebab>/map.tmj` | `<template-kebab>` = khoá template đổi `_` thành `-` (ví dụ `team_office` → `team-office`) |
| Tileset gốc | `assets-private/tilesets/<name>.tsx` + `<name>.png` | Tên kebab-case: `floor`, `walls`, `decor`, `construction`, `collision` |
| Map xuất | `maps/<template-kebab>/map.json` trên R2 (dev: `apps/web/public/maps/…`) | Export As JSON, **Embed tilesets**, định dạng layer CSV (Phaser không đọc nén) |
| Biến thể theo cấp xóm | `maps/<template-kebab>/floor-l2.png`… | Cùng bố cục ô với tileset gốc |
| Dữ liệu va chạm cho server | `maps/<template-kebab>/grid.json` | Sinh bởi `bun run maps:build` từ map JSON (mục 4.7) |

Riêng `team_office` ở v1 dữ liệu vẽ lấy từ công cụ `design/` thay Tiled (chủ dự án chốt 02/12/2026, xem `_decisions.md`): `maps:build` đọc `design/world-layout.team_office.compact.json` và `design/collision.team_office.json`, sinh `render.json` cho `world-view`.

Bản Tiled tối thiểu: 1.10. Không dựa vào trường `type`/`class` của object (đổi tên giữa các bản); mọi thứ nằm ở `name` và thuộc tính tuỳ chỉnh.

### 4.2 Layer và thứ tự (dưới lên trên)

| # | Tên | Kiểu | Phaser | Tileset | Nội dung |
|---|---|---|---|---|---|
| 1 | `floor` | tile | `TilemapGPULayer` | `floor` | Sàn, cỏ, đường |
| 2 | `floor-decor` | tile | `TilemapGPULayer` | `floor` | Thảm, vạch kẻ, bóng cố định trên sàn |
| 3 | `walls` | tile | ảnh theo ô, mỗi ô một depth `1000 + sortY` (§5) | `walls` | Gờ và mặt tường, khung cửa. Ô có `collides: true` |
| 4 | `wall-decor` | tile | `TilemapLayer` | `decor` | Cửa sổ, tranh cố định, ổ điện trên **mặt tường bắc**; vẽ cùng đường sắp xếp với ô tường nó treo vào, cộng 0,5 (§5) |
| 5 | `decor` | object | sprite, sắp theo y | `decor` | Đồ trang trí đứng tự do vẽ sẵn, không phải SpaceItem (cây cảnh lớn, cột, quầy). Tile object |
| 6 | `items` | object | sprite, sắp theo y | (catalog) | SpaceItem có sẵn của template (`builtin: true`) |
| 7 | `over` | tile | `TilemapLayer`, depth cao | `walls` | Lanh tô cửa, gờ tường nam, mái hiên, tán cây: luôn vẽ **trên** nhân vật |
| 8 | `collision` | tile | không vẽ | `collision` | Ô chặn bổ sung (vô hình): mép nước, hàng rào mảnh |
| 9 | `zones` | object | không vẽ (chỉ báo vẽ riêng) | — | Object `zone:<key>`, `door:<key>` |
| 10 | `spawns` | object | không vẽ | — | Điểm xuất hiện |
| 11+ | `area:<key>` | **group** | xem 4.6 | — | Một khu mở khoá dần; chứa sub-layer cùng tên 1–8 + `meta` |

- Tên layer khác danh sách này bị `maps:build` báo lỗi (tránh gõ sai).
- **Một tileset mỗi layer** cho mọi layer tile (bắt buộc với GPU layer, giữ luôn cho layer thường để đơn giản). Tileset ghép bằng script từ nhiều nguồn LimeZu; tối đa 4096 × 4096 px.
- Không vẽ bằng tile những thứ nhân vật có thể đi **cả trước lẫn sau** (bàn, cây, kệ, tủ, cột). Những thứ đó là object ở `decor` hoặc `items` để sắp theo y.

### 4.3 Thuộc tính tile

| Thuộc tính | Kiểu | Đặt ở | Ý nghĩa |
|---|---|---|---|
| `collides` | bool | tileset `walls`, `collision`, `decor` | Ô chặn đi lại |
| `footprint` | string `"w,h"` | tile object ở `decor` | Số ô **chiếm khi bắt dính** tính từ đáy-trái hình (mặc định `1,1`). Chỉ cho luật đặt đồ (§7.3), **không quyết định va chạm** (§4.3a) |
| `zoneWall` | bool | tileset `walls` | Ô cửa của zone; world dùng khi zone khoá (tuỳ chọn, xem `door:<key>`) |

### 4.3a Hình va chạm và vùng tương tác của đồ vật

Theo `_decisions.md` mục "Va chạm và vùng tương tác của thế giới" (04/11/2026):

- Va chạm thuộc về **đồ vật (`SpaceItem`)**, không thuộc từng mảnh hình. Một đồ vật gồm một hoặc nhiều mảnh hình (bàn họp có thể là nhiều mảnh) và mang `collider[]` (chặn đường) và `interact[]` (vùng tương tác, không chặn).
- Mỗi hình là chữ nhật (`rect`: x, y, w, h), đa giác (`poly`: points) hoặc hình tròn (`circle`: x, y là tâm, r là bán kính; chủ dự án chốt 30/11/2026), đơn vị **px thế giới** (32 px/ô), toạ độ tính từ góc **đáy-trái** của đồ vật. `collider` rỗng nghĩa là đi xuyên qua được (thảm, đồ treo tường).
- Phân loại dùng trường có sẵn: `function` (`null` = trang trí) và `builtin`. Hình va chạm không phụ thuộc loại. Mỗi đồ vật có một kiểu kích hoạt `trigger` cho các `interact` của nó (chủ dự án chốt 02/12/2026): `auto` (mặc định) có hiệu lực khi chân nhân vật nằm trong vùng; `press` có hiệu lực khi chân nhân vật nằm trong vùng **và** người chơi bấm phím tương tác (cần message realtime mới, chưa có). Ở v1 chỉ chạy `auto` (cửa); `press` mới được vẽ và lưu, chưa chạy hành vi.
- **Thứ tự che khuất theo kiểu Godot** (chủ dự án chốt 30/11/2026): mỗi đồ vật có một **đường sắp xếp** (`sortY`, tương đương `y_sort_origin` của Godot), toạ độ cùng hệ với hình, tính từ đáy-trái của đồ. Không đặt tay thì tự tính từ đáy nhìn thấy thấp nhất của các mảnh. Nhân vật có chân phía trên đường này thì nằm sau đồ, phía dưới thì nằm trước. `z` chỉ là lớp thô, so sánh trước; không có quy tắc "đứng bên cạnh thì vẽ nhân vật lên trên".
- **Va chạm theo trạng thái** (chủ dự án chốt 30/11/2026): `collider` là bản đồ tên trạng thái → danh sách hình, luôn có `default`. Trạng thái không có hình riêng thì dùng `default`; chỉ đồ có trạng thái khác nhau mới khai báo thêm (v1: cửa có `open`). Tên trạng thái khác `default` phải đăng ký một chỗ trong code.
- **Tường theo loại sprite** (chủ dự án chốt 30/11/2026): mỗi ô tường là một đồ vật đặc biệt; các ô có ảnh giống hệt nhau là cùng một loại và dùng chung hình va chạm và `sortY` (như TileSet). Khoá loại tường tính từ ảnh, tên người đọc là tuỳ chọn.
- **Vùng tương tác của cửa**: cửa có `trigger` là `auto`, mở khi chân nhân vật nằm trong `interact` của nó; đóng lại khi ra ngoài. Cửa có `trigger` là `press` không tự mở. Hình cửa chạy hoạt ảnh qua các khung trung gian (§7.1, chủ dự án chốt 02/12/2026); hoạt ảnh chỉ là phần vẽ, trạng thái va chạm đổi ngay theo `interact` như trên. Cửa `auto` chỉ mở khi mọi `DoorGate` đăng ký (theo thứ tự) cho phép ít nhất một người đang đứng trong `interact`; `DoorGate` đầu tiên từ chối thì cửa giữ đóng. Ba cổng có sẵn: area chưa mở khoá (cửa thuộc area giữ đóng), zone đang khoá phòng (người ngoài chưa được vào), người đó không được vào zone (`zone_access`). Cửa mang sẵn ràng buộc trong dữ liệu bản đồ: `areaKey` (area có cổng đặt cửa, hoặc `null`) và `zoneKey` (`mapKey` của zone cửa dẫn vào, hoặc `null`). Công cụ sinh dữ liệu (`scripts/gen-team-office-map.ts`) suy ra hai trường này một lần từ file xuất (area có chữ nhật cổng chứa tâm `interact` đầu tiên của cửa; zone nằm trong tầm, tức bán kính, của hình đó) và báo lỗi nêu tên cửa khi có hai ứng viên; mã chạy chỉ đọc, không đoán từ hình học. Hình vẽ cửa lấy trạng thái từ chính quyết định này (cùng các cổng), không có luật mở cửa thứ hai trong `world-view`. Cổng, `DoorGateVerdict` và các hook `onOpen`/`onClose` xem `packages/core/src/sim/README.md`; đăng ký thêm luật mới là viết một hàm cổng, không sửa `syncDoors`. Cửa đang đè lên chân ai đó thì không đóng.
- Dữ liệu hình đã vẽ cho `team_office` nằm ở `design/collision.team_office.json` (đồ và loại tường) cho tới khi chốt nơi lưu chính thức.

### 4.4 Object layer `zones`

| Object | Hình | Thuộc tính | Bắt buộc |
|---|---|---|---|
| `zone:<key>` (ví dụ `zone:meeting-a`) | rectangle hoặc polygon | `title` string: tên mặc định ("Phòng họp A") | có |
| | | `privacy`: `open` \| `private` (mặc định `open`; `private` hoãn, 02 §2.2) | không |
| | | `mode`: `talk` \| `quiet` \| `stage` (mặc định `talk`) | không |
| | | `capacity` int: sức chứa khuyến nghị (UI cảnh báo, không chặn cứng) | có |
| | | `area` string: khoá area chứa zone (nếu zone thuộc khu chưa mở) | không |
| `door:<key>` | rectangle theo ô cửa | trùng `<key>` với zone | có, ≥ 1 |
| `stage:<key>` | rectangle | chỉ với `mode: stage`, vùng người nói | khi `stage` |
| `label:<key>` | point | vị trí tên zone, ổ khoá, biển lịch (mặc định: tâm cạnh trên zone) | không |

- `<key>` là kebab-case, ổn định mãi mãi trong template (bảng `zones` tham chiếu nó). Đổi tên hiển thị thì sửa `zones.name` ở DB, không sửa key.
- Zone không chồng lên nhau. Sảnh là area, **không** phải zone: đứng ở sảnh thì dùng Proximity.
- Khi zone bị **ZoneLock**, world coi cạnh zone là tường đối với người ngoài; ô `door:<key>` là chỗ hiện nút **Xin vào**.

### 4.5 Object layer `items` và `spawns`

`items`: mỗi object là một SpaceItem có sẵn (`builtin: true`).

| Trường Tiled | Kiểu | Ý nghĩa |
|---|---|---|
| `name` | string kebab-case | Khoá ổn định trong template, ví dụ `lobby-cabinet`. Server tạo `space_items` theo khoá này |
| thuộc tính `item` | string | `itemKey` trong `packages/core/src/catalog/items.ts`, món có `builtin: true` (`cabinet`, `calendar`, `whiteboard`, `note_board`) |
| thuộc tính `dir` | `down` \| `left` \| `right` \| `up` | Hướng đặt, mặc định `down` |
| thuộc tính `zone` | string | Khoá zone sở hữu (bắt buộc với `shelf`, `whiteboard` trong zone) |
| vị trí | point | Góc trái-dưới footprint, bắt dính ô |

Món có sẵn bắt buộc mọi template: `cabinet` (tủ tài liệu) và `calendar` (tấm lịch) ở sảnh; ít nhất một `whiteboard` (cấp xóm 1 = 1 bảng trắng). Chỉ món có `builtin: true` trong `items.ts` (`whiteboard`, `note_board`, `cabinet`, `calendar`) mới được đặt ở layer `items`; đồ trang trí cố định khác dùng layer `decor`.

`spawns`: point tên `spawn` (nhiều điểm, chỉ trong area sảnh). Server chọn điểm trống gần nhất, rải ngẫu nhiên trong bán kính 2 ô để người vào cùng lúc không chồng nhau.

### 4.6 Area (khu mở khoá dần)

Mỗi khu là **group layer** `area:<key>` (ví dụ `area:terrace`). Phaser làm phẳng group thành tên `area:terrace/floor`… Sub-layer:

| Sub-layer | Như layer gốc | Ghi chú |
|---|---|---|
| `floor`, `floor-decor`, `walls`, `wall-decor`, `over`, `collision` | 1, 2, 3, 4, 7, 8 | Chỉ vẽ phần thuộc khu |
| `decor`, `items` | 5, 6 | Đồ của khu |
| `meta` (object) | — | `bounds` (rect/polygon: phạm vi khu), `gate` (rect: ô bị chặn khi khoá, đặt ở cửa nối), thuộc tính `title` ("Sân thượng"), `cost` (Xu, đề xuất) |

- Layer gốc không chứa gì bên trong `bounds` của area. Map xuất ra vẫn chứa mọi khu.
- Khu chưa mở: client **không tạo** sub-layer, phủ lớp **công trường** (tileset `construction`: nền đất, rào chắn, biển báo) lên `bounds` kèm thanh tiến độ Công trình (Build). World chặn mọi ô trong `bounds` và ô `gate`.
- Nhận `area:unlocked`: client tạo sub-layer (`TilemapLayer`, mở 1 lần), chạy pháo hoa, gỡ công trường. Sub-layer `floor` của area dùng `TilemapLayer` thường (không cần GPU vì nhỏ).
- Khu đầu tiên (sảnh) **không** là `area:`; nó nằm ở layer gốc. Mỗi template có 2 area (cấp xóm 3 mở khu thứ 2 qua Công trình).

### 4.7 Build map

`bun run maps:build` (đề xuất, nằm ở `packages/world-view/scripts`) đọc `map.json` và:
1. Kiểm tra tên layer, khoá `zone:`/`door:`/`area:`, `itemKey` có trong catalog, mỗi layer một tileset, mỗi zone có `door`.
2. Sinh `grid.json` cho `SpaceSim` (lõi thuần, không đọc Tiled): kích thước, mảng bit chặn của layer gốc, bit chặn từng area, đa giác zone, ô cửa, điểm spawn, hình va chạm (`collider`) và vùng tương tác (`interact`) của đồ có sẵn.
3. Kiểm tra đường đi: từ spawn tới mọi `door:` (BFS, khi mọi area đã mở và khi chưa mở area nào).

## 5. Sắp xếp độ sâu (depth sorting)

| Nhóm | Depth Phaser | Ghi chú |
|---|---|---|
| `floor` | 0 | |
| `floor-decor` | 1 | |
| Bóng đổ | 2 | Một sprite elip mỗi vật/nhân vật |
| `walls` | `1000 + sortY` của loại tường (cùng `y`: cộng `x / 100000`, rồi cộng 0,05 để tường thắng nhân vật và đồ vật có cùng `y`) | Mỗi ô tường là một ảnh sắp theo `sortY` như đồ vật. Nhân vật đứng phía nam tường thì tường nằm sau; phía bắc mặt tường không có ai đứng vì bị chặn |
| `wall-decor`, đồ treo tường | `1000 + sortY` của ô tường nó treo vào, cộng 0,5 | Bảng trắng, lịch, màn chiếu |
| **Thế giới sắp theo y** | `1000 + y` | Nhân vật (`y` = chân), đồ vật (`y` = đáy footprint), object `decor`. Cùng `y`: cộng `x / 100000` |
| `over` | 100 000 | Lanh tô, mái, tán cây |
| Bóng mờ nhân vật bị che | 100 001 | Xem dưới |
| Chỉ báo bản đồ (tên, bong bóng, ổ khoá, biển) | 200 000+ | Kích thước không đổi theo zoom |

- Đồ có footprint nhiều hàng (bàn họp 4×2) dùng `y` = đáy footprint. Nhân vật đứng ở hàng trên của bàn vẫn bị bàn che vì chân nhân vật không thể nằm trong hình va chạm của bàn.
- Nhân vật có chân đúng trên đường của một ô tường (ví dụ đứng trên ô nắp tường không có hình va chạm) nằm sau ô tường đó, nên không đổi thứ tự giữa lúc chân ở phía bắc đường và lúc chân chạm đường.
- Đồ treo tường sắp theo đường của ô tường chứa nó (cộng 0,5 để luôn nằm trên ô đó), không theo footprint sàn.
- **Vùng che khuất**: khi hộp thân avatar của mình (hoặc avatar đang theo dõi) giao với ô không rỗng của `over`, vẽ thêm bản sao avatar đó tô một màu (`setTint(c).setTintMode(Phaser.TintModes.FILL)`, alpha 0,35) ở depth 100 001. Chỉ áp dụng cho tối đa 1–3 avatar (của mình, người đang nói chuyện) để tiết kiệm.
- Tán cây lớn tách 2 phần: thân là object `decor` (sắp theo y), tán ở `over`.

## 6. Hiển thị trên bản đồ và LOD

Chỉ báo bản đồ vẽ trong Phaser bằng chữ/biểu tượng vector (không pixel art), scale `1/zoom` để giữ kích thước màn hình cố định.

| Thứ | Gần (`near`) | Vừa (`mid`) | Toàn cảnh (`far`) |
|---|---|---|---|
| Nhân vật | Sprite ghép lớp, hoạt ảnh đầy đủ | Sprite, hoạt ảnh đi giảm còn 2 khung (đề xuất) | Chấm tròn 8 px màn hình, màu theo `Presence`; viền trắng = bản thân |
| Tên (`displayName`) | Mọi người, dưới chân | Chỉ bạn bè và người cùng zone | Ẩn, rê chuột/chạm mới hiện |
| Vòng đang nói | Vòng sáng quanh chân | Vòng nhỏ | Chấm nhấp nháy |
| Bong bóng (`Bubble`) | Hiện 4 giây | Rút gọn 1 dòng | Ẩn |
| Biểu cảm (`Emote`) | Trên đầu, 3 giây | Trên đầu, nhỏ hơn | Ẩn |
| Tên zone | Nhãn mờ ở `label:<key>` khi đứng gần cửa | Nhãn luôn hiện | Nhãn luôn hiện, chữ đậm |
| Ổ khoá (ZoneLock) | Ở cửa (`door:<key>`) và cạnh tên zone | Cạnh tên zone | Cạnh tên zone (**luôn thấy**) |
| Zone `private` | Biểu tượng khiên nhỏ cạnh tên | Như gần | Như gần |
| Biển "Đang có lịch: …" | Biển trên cửa, có tên sự kiện | Chip "Đang có lịch" | Biểu tượng lịch cạnh tên zone (luôn thấy) |
| Zone đang họp | — | — | Chip "🎥 4" (số người trong zone có media) ở tâm zone |
| Đồ vật | Sprite đầy đủ, trạng thái | Sprite | Sprite (cùng tile GPU), không viền sáng |
| Công trường | Lớp phủ + thanh tiến độ + tên khu | Như gần | Lớp phủ + % |
| Viền sáng khi rê chuột vào đồ | Có (`filters.internal.addGlow()`) | Không | Không |

## 7. Đồ vật (SpaceItem) trên bản đồ

### 7.1 Kích thước và hình (khớp `packages/core/src/catalog/items.ts`)

`items.ts` là nguồn sự thật về `itemKey`, giá, `function`. Các trường `footprint`, `placement`, `walkable` trong đó viết trước khi có asset nên là **bản nháp**; **hình va chạm không lấy từ đây** mà từ `collider` của đồ vật (§4.3a). Bảng dưới chỉ thêm phần hình.

- `placement: 'floor'`: footprint là ô sàn bị chiếm; hình trồi lên phía trên footprint.
- `placement: 'wall'`: footprint là **hàng ô sàn sát chân tường bắc** (h = 1, w = số ô dọc tường); hình treo trên **mặt tường** ngay phía trên (2 hàng mặt tường). Đồ treo tường **không có `collider` trên sàn** (đi xuyên qua được); người đứng ở hàng sàn trước nó để dùng, vùng đó là `interact`.

| `itemKey` | `function` | Footprint (items.ts) | placement | Hình (ô, rộng × cao) | Hướng | Trạng thái hình |
|---|---|---|---|---|---|---|
| `whiteboard` | whiteboard | 2 × 1 | wall | 2 × 2 trên mặt tường | `down` | trống · có nét vẽ (Board có nội dung) |
| `note_board` | note_board | 1 × 1 | wall | 1 × 2 | `down` | trống · có giấy ghi chú |
| `calendar` | calendar | 1 × 1 | wall | 1 × 1 | `down` | thường · chấm đỏ (có sự kiện hôm nay) · sáng (đang diễn ra) |
| `fame_board` | fame_board | 2 × 1 | wall | 2 × 2 | `down` | chữ do server cấp, vẽ bằng Text |
| `projector` | projector | 3 × 1 | wall | màn 3 × 2 trên tường + máy chiếu nhỏ ở footprint | `down` | tắt · chiếu (texture chia sẻ màn hình lên màn) |
| `cabinet` | cabinet | 2 × 1 | floor | 2 × 2 | `down` | đóng · mở (có người đang xem) |
| `shelf` | shelf | 2 × 1 | floor | 2 × 3 | `down` | 4 trạng thái, mục 7.2 |
| `radio` | radio | 1 × 1 | floor | 1 × 1 | `down` | tắt · bật (nốt nhạc bay) |
| `recorder` | recorder | 1 × 1 | floor | 1 × 2 | 4 hướng | chờ · REC (đèn đỏ nháy) |
| `mascot_cat` | mascot | 1 × 1, đi qua được | floor | 1 × 1, tự đi | 4 hướng | ngủ · ngồi · đi dạo · vui (đề xuất theo số người online: ≤ 1 · 2–4 · 5–9 · ≥ 10) |
| `potted_plant` | — | 1 × 1 | floor | 1 × 2 | `down` | |
| `big_plant` | — | 1 × 1 | floor | 2 × 3 (tán rộng hơn footprint) | `down` | |
| `floor_lamp` | — | 1 × 1 | floor | 1 × 2 | `down` | tắt · sáng |
| `bench` | — | 2 × 1 | floor | 2 × 1 | `down`, `up` | |
| `sofa` | — | 2 × 1 | floor | 2 × 2 | `down`, `up` | |
| `rug` | — | 2 × 2, đi qua được | floor | 2 × 2, depth `floor-decor` | `down` | |
| `wall_clock` | — | 1 × 1 | wall | 1 × 1 | `down` | |
| `painting` | — | 1 × 1 | wall | 1 × 1 | `down` | |

- Bàn làm việc, bàn họp, bục, quầy, ghế cố định **không** có trong catalog bán: đặt chúng thành `SpaceItem` có sẵn của template (`builtin: true`), không mua, không cất được; mỗi đồ gồm một hoặc nhiều mảnh hình và mang `collider`/`interact` (§4.3a). Layer `decor` chỉ giữ phần hình trang trí thuần, không va chạm, không tương tác. Nếu sau này cần bán, thêm vào `items.ts` trước.
- Sprite đồ vật: nét 16 px/ô, điểm neo **đáy-trái footprint**. Trạng thái là các khung nằm ngang trong một spritesheet `<item-key-kebab>.png` (ví dụ `mascot-cat.png`), cột = trạng thái, hàng = hướng (thứ tự `DIRS`). Riêng cửa: các cột là các khung của hoạt ảnh, từ khung 0 (`default`) đến khung `open`; cửa mở thì chạy tiến từ khung 0 đến khung `open`, cửa đóng thì chạy lùi về khung 0, đổi giữa chừng thì chạy tiếp từ khung hiện tại theo hướng mới, mặc định 12 khung mỗi giây (chủ dự án chốt 02/12/2026).
- Hướng: chỉ món có nhiều hướng mới xoay được (`left`/`right` có thể lật ngang nếu món đối xứng). Không xoay tự do.

### 7.2 Kệ tài liệu: 4 trạng thái (đề xuất)

| Khung | Điều kiện | Hình |
|---|---|---|
| 0 trống | 0 file | Kệ gỗ trống |
| 1 vài cuốn | 1 – 49% sức chứa (cấp 3 tính trên 60) | 2–3 bìa hồ sơ |
| 2 đầy | ≥ 50% | Kín hồ sơ |
| 3 đầy và sáng | Kệ cấp 3 và ≥ 30 file | Kín + quầng sáng vàng nhẹ (tô thêm, không cần filter) |

Ghim 3 file lên tường (kệ cấp 2): 3 tờ giấy nhỏ trên mặt tường bắc của zone, phía trên kệ.

### 7.3 Quy tắc đặt đồ (server kiểm tra trong `packages/core`)

1. Footprint nằm trọn trên ô sàn của layer gốc hoặc area **đã mở**, không chồng ô chặn, không chồng footprint đồ khác.
2. Không chặn cửa: cấm đặt trong ô `door:*`, ô `gate` và 1 ô liền trước/sau mỗi cửa.
3. Không cắt đường: sau khi đặt, BFS từ spawn vẫn tới được mọi `door:` (dùng `grid.json` + hình va chạm hiện có).
4. Món `placement: 'wall'` chỉ đặt khi cả hàng footprint nằm sát chân một tường bắc (ô ngay trên là mặt tường); không chồng đồ treo khác hay `wall-decor`.
5. Món `zoneOnly` (`shelf`, `projector`, `recorder`) phải nằm trọn trong một zone (gán `zoneId`); giới hạn số lượng theo `limit` trong `items.ts`.
6. Số ô đặt đồ theo cấp xóm (12 · 24 · 40 · …) đếm tổng footprint của đồ mua, không tính đồ có sẵn.

## 8. Mẫu xóm (Template)

Mọi template có: sảnh (layer gốc) với tủ tài liệu, lịch, spawn; 3–5 zone; 2 area mở dần. Tên zone là mặc định, space đổi được.

| Khoá `template` | Tên hiện | Hợp với | Kích thước (đề xuất) |
|---|---|---|---|
| `team_office` | Văn phòng nhóm | Team làm dự án, nhóm làm việc | 60 × 40 ô |
| `club_house` | Nhà CLB | CLB, cộng đồng, workshop 30–40 người | 70 × 45 ô |
| `class_hall` | Dãy lớp | Lớp học, giờ tiếp sinh viên, nhóm môn | 64 × 42 ô |
| `cozy_house` | Nhà chung | Nhóm bạn, sinh hoạt, giải trí | 50 × 36 ô |

### 8.1 `team_office` · Văn phòng nhóm

| Phần | Khoá | Tên mặc định | privacy · mode · sức chứa |
|---|---|---|---|
| Sảnh | (gốc) | Sảnh | — |
| Zone | `zone:meeting-a` | Phòng họp A | open · talk · 10 |
| Zone | `zone:meeting-b` | Phòng họp B | open · talk · 6 |
| Zone | `zone:focus` | Góc yên lặng | open · quiet · 12 |
| Zone | `zone:pantry` | Góc cà phê | open · talk · 8 |
| Area 1 | `area:terrace` | Sân thượng (giải trí, có `zone:terrace-lounge` talk · 12) | Công trình 1.000 Xu |
| Area 2 | `area:studio` | Phòng thuyết trình (`zone:studio` stage · 40) | Công trình 2.000 Xu, cần cấp xóm 3 |
| Đồ có sẵn | | Sảnh: `cabinet`, `calendar`. Phòng họp A: `whiteboard`. Phòng họp B: `note_board`. Layer `decor`: bàn làm việc × 6 (Góc yên lặng), bàn tròn, ghế (Góc cà phê), bàn họp (2 phòng họp) | |

### 8.2 `club_house` · Nhà CLB

| Phần | Khoá | Tên mặc định | privacy · mode · sức chứa |
|---|---|---|---|
| Sảnh | (gốc) | Sảnh | — |
| Zone | `zone:hall` | Hội trường | open · stage · 40 |
| Zone | `zone:team-a` | Phòng ban 1 | open · talk · 8 |
| Zone | `zone:team-b` | Phòng ban 2 | open · talk · 8 |
| Zone | `zone:lounge` | Góc trò chuyện | open · talk · 10 |
| Area 1 | `area:garden` | Vườn (vườn cây của Garden, `zone:garden-circle` talk · 12) | 1.000 Xu |
| Area 2 | `area:workshop` | Xưởng (`zone:workshop` talk · 16, nhiều bảng trắng) | 2.000 Xu, cấp xóm 3 |
| Đồ có sẵn | | Sảnh: `cabinet`, `calendar`. Hội trường: `whiteboard`. Phòng ban: `note_board`. Layer `decor`: bục, ghế hội trường, bàn họp | |

### 8.3 `class_hall` · Dãy lớp

| Phần | Khoá | Tên mặc định | privacy · mode · sức chứa |
|---|---|---|---|
| Sảnh | (gốc) | Hành lang | — |
| Zone | `zone:main-room` | Phòng chung | open · stage · 40 |
| Zone | `zone:group-1` | Phòng nhóm 1 | open · talk · 6 |
| Zone | `zone:group-2` | Phòng nhóm 2 | open · talk · 6 |
| Zone | `zone:group-3` | Phòng nhóm 3 | open · talk · 6 |
| Zone | `zone:reading` | Phòng đọc | open · quiet · 16 |
| Zone | `zone:office` | Phòng tiếp | private · talk · 4 (`private` hoãn, giai đoạn này là `open`; 02 §2.2) |
| Area 1 | `area:courtyard` | Sân (`zone:courtyard` talk · 20) | 1.000 Xu |
| Area 2 | `area:lab` | Phòng thực hành (`zone:lab` talk · 12) | 2.000 Xu, cấp xóm 3 |
| Đồ có sẵn | | Hành lang: `cabinet`, `calendar`. Phòng chung: `whiteboard`. Mỗi phòng nhóm: `note_board`. Layer `decor`: bục, bàn tròn, giá sách cố định | |

### 8.4 `cozy_house` · Nhà chung

| Phần | Khoá | Tên mặc định | privacy · mode · sức chứa |
|---|---|---|---|
| Sảnh | (gốc) | Phòng khách | — |
| Zone | `zone:kitchen` | Bếp | open · talk · 8 |
| Zone | `zone:game-room` | Phòng chơi | open · talk · 8 |
| Zone | `zone:quiet-corner` | Góc yên lặng | open · quiet · 6 |
| Area 1 | `area:rooftop` | Sân thượng (`zone:rooftop` talk · 12) | 1.000 Xu |
| Area 2 | `area:backyard` | Sân sau (`zone:backyard` talk · 16, vườn) | 2.000 Xu, cấp xóm 3 |
| Đồ có sẵn | | Phòng khách: `cabinet`, `calendar`. Góc đọc: `whiteboard`. Layer `decor`: sofa, bàn ăn, kệ game | |

- Giá Công trình theo `_decisions.md` (1.000–2.000 Xu); tỉ lệ đóng góp khác do `02-domain.md` chốt.
- Bản đầu tiên vẽ `team_office` (dùng cho demo), sau đó `club_house`. Hai mẫu còn lại vẽ khi beta.

## 9. Bản đồ tiến hoá theo cấp xóm (đề xuất)

| Cấp xóm | Thay đổi nhìn thấy | Cách làm |
|---|---|---|
| 1 | Bản đồ gốc, tường trắng ngà, sàn mặc định | Tileset gốc |
| 2 | Chọn 1 trong 3 **bảng màu** tường/sàn (ấm · mát · tối); bậu cửa có cây | Tileset `floor-l2-<palette>.png`, `walls-l2-<palette>.png` cùng bố cục ô; đổi texture của tileset, không đổi map |
| 3 | Mở area thứ 2; biển tên xóm ở sảnh; đèn trang trí sảnh | Area + object `decor` có thuộc tính `minLevel: 3` |
| 4 | Thảm đỏ, cờ "Xóm nổi bật" ở sảnh; sân khấu mở rộng 100 người | Object `decor` có `minLevel: 4`; zone stage tăng `capacity` theo cấp (server) |

- Object `decor` có thuộc tính tuỳ chọn `minLevel` (int): chỉ hiện khi cấp xóm ≥ giá trị đó.
- Đổi bảng màu là cài đặt của space (Owner/Admin), lưu ở `spaces` (agent DB chốt cột).

## 10. Hiệu năng (đề xuất, đo bằng map thật)

| Biện pháp | Lý do |
|---|---|
| `floor`, `floor-decor` dùng `TilemapGPULayer` | 1 draw call mỗi layer, rẻ khi zoom toàn cảnh |
| Ít tileset, ghép atlas cho đồ vật (`items-atlas.png`) | Ít đổi texture, batch tốt |
| Nhân vật ghép sẵn 1 texture mỗi Look (`13-avatar.md`) | 1 sprite mỗi avatar thay vì 8 |
| Toàn cảnh: avatar thành chấm (1 texture dùng chung, tint) | 50–150 chấm gần như miễn phí |
| Chữ (tên) chỉ tạo khi cần hiện, huỷ khi ẩn lâu | Tránh 50 canvas text ở toàn cảnh |
| Ngân sách | 60 FPS với 50 avatar, map 60 × 40, laptop tầm trung (Intel Iris Xe / M1), Chrome |

## Lịch sử thay đổi

| Ngày | Thay đổi |
|---|---|
| 17/10/2026 | v0.1: bản đầu |
| 04/11/2026 | Spec thế giới là bản nháp viết trước khi có asset. Va chạm theo hình của đồ vật (`collider`, `interact`, §4.3a), `footprint` chỉ còn cho bắt dính và luật đặt đồ; tường bám chân tường; nhân vật đi xuyên nhau; lọt khe 6 px; hitbox nhân vật là hằng số tạm. Xem `_decisions.md` |
| 30/11/2026 | §4.3a: hình `circle`, va chạm theo trạng thái, tường theo loại sprite, `sortY`; hộp chân 28 × 14 (xem `_decisions.md`). |
| 03/12/2026 | §3: hộp chân đổi từ 28 × 14 sang 26 × 14 (xem `_decisions.md`). |
| 02/12/2026 | §4.3a: `trigger` (`auto`/`press`) cho `interact`; §4.1: `team_office` v1 lấy dữ liệu vẽ từ công cụ `design/` thay Tiled (xem `_decisions.md`). |
| 02/12/2026 | §4.3a, §7.1: cửa chạy hoạt ảnh qua các khung trung gian của sheet nguồn thay vì đổi khung tức thì; chỉ là phần vẽ (xem `_decisions.md`). |
| 03/12/2026 | §4.2, §5: tường sắp theo `sortY` như đồ vật (depth `1000 + sortY`), đồ treo tường vẽ ở đường của ô tường nó treo cộng 0,5 thay cho depth cố định 3 và 4 (xem `_decisions.md`). |
| 02/12/2026 | §1.3: bộ nhân vật là ba lớp `body`, `outfit`, `hair` vẽ sẵn màu từ Sprite Lab, thay cho bộ 8 lớp (xem `_decisions.md`). |
| 03/12/2026 | §4.3a: cửa chỉ mở khi các `DoorGate` cho phép (area, khoá phòng, `zone_access`); client dự đoán bằng cùng các cổng (xem `_decisions.md`). |
| 03/12/2026 | §5: cùng `y`, ô tường thắng nhân vật và đồ vật (cộng 0,05), để nhân vật không nhảy ra trước tường khi chân chạm đường sắp xếp (xem `_decisions.md`). |
| 03/12/2026 | §4.3a: cửa mang sẵn `areaKey` và `zoneKey` trong dữ liệu bản đồ do công cụ sinh dữ liệu suy ra một lần, thay cho việc đoán từ hình học lúc chạy; hình vẽ cửa lấy trạng thái từ các cổng (xem `_decisions.md`). |
