# Đề xuất: cơ chế va chạm (collision) cho thế giới Xóm

> **Trạng thái: bản nháp để chủ dự án duyệt.** Chưa phải spec. Chưa sửa `spec/`, `packages/` hay glossary. Phần nào lệch hoặc mở rộng spec hiện tại đều được đánh dấu **[ĐỀ XUẤT]** và chờ duyệt (theo `AGENTS.md`: đổi thiết kế đi qua chủ dự án, rồi mới ghi `spec/_decisions.md`).
> Bản thử trực quan: `design/world-team-office.html` → **Đặt vật thể** → tick **Hiện va chạm**.

## 1. Spec đã quyết gì (giữ nguyên, không đổi)

Đọc từ `spec/12-world.md` §2.1, §2.3, §4.2–4.3, §4.7, `spec/04-realtime.md`, `spec/03-architecture.md`:

| Điều đã có | Nguồn |
|---|---|
| Server quyết định vị trí và va chạm; `SpaceSim` là lõi thuần trong `packages/core`, **client chạy cùng `SpaceSim`** để dự đoán | 03 §, 04 |
| Tốc độ 4 ô/giây (128 px/s), tick 15 Hz; server từ chối bước nhanh hơn | 04 |
| Hộp va chạm nhân vật **20 × 12 px ở chân**, tâm dưới khung | 12 §2.3 |
| Chặn theo ô: `collides` (tile), `footprint "w,h"` từ đáy-trái (`"0,0"` = không chặn), layer `collision` cho ô chặn vô hình | 12 §4.2–4.3 |
| `maps:build` sinh `grid.json` cho `SpaceSim`: mảng bit chặn của layer gốc, **bit chặn từng area**, ô cửa, spawn, footprint đồ | 12 §4.7 |
| Đồ treo tường không có footprint sàn | 12 §2.1 |
| Sau khi đặt đồ, BFS từ spawn vẫn phải tới được mọi `door:` | 12 (dòng "Không cắt đường") |
| Dời/cất đồ → world cập nhật va chạm của `SpaceSim`; mở area → world nạp lại va chạm | 04, 03 |

→ **Hướng đi của đề xuất này là điền nốt các chỗ spec chưa nói**, không thay thế nền tảng đó.

## 2. Học từ Godot (và các engine khác) — lấy gì, bỏ gì

| Ý tưởng engine | Lấy cho Xóm | Không lấy, vì sao |
|---|---|---|
| **Collision layer / mask** (Godot `collision_layer`, `collision_mask`): mỗi thứ thuộc một số lớp, mỗi bên chỉ xét lớp mình quan tâm | Mỗi ô có **bit cờ** (mục 3.1). Nhân vật xét một mask; thêm loại chắn mới = thêm bit, không đổi code di chuyển | Không cần 32 lớp: 8 bit đủ |
| **TileSet physics layer**: hình va chạm gắn vào từng tile, vẽ map là tự có va chạm | Đồ vật có **định nghĩa** (`ObjectDef`) mang sẵn footprint; đặt đồ là tự có va chạm (mục 3.2) | Không dùng polygon va chạm tuỳ ý: lưới ô đủ cho nhìn 3/4 và rẻ cho server |
| **Custom data layers** trên tile (Godot 4) | Cờ ngữ nghĩa (`seat`, `door`, `soft`) để gameplay đọc, không chỉ "chặn / không" | — |
| **`move_and_slide`**: chạm tường thì trượt dọc tường, không dừng khựng | Tách trục X rồi Y, trượt dọc tường; cộng **hỗ trợ lọt khe** ở mép (mục 3.3) | Không dùng vật lý động (rigid body): quá nặng, khó đồng bộ client–server |
| **`AStarGrid2D` / NavigationServer** | Bấm điểm đến → A\* trên cùng lưới, có **độ phồng** theo hộp 20×12 (mục 3.4) | Không dùng navmesh: bản đồ dạng lưới |
| **Area2D** (vùng kích hoạt, không chặn) | Đã có tương đương: `zones`, `door:`, `stage:` — **giữ tách khỏi va chạm** (mục 3.5) | — |
| **One-way collision / y-sort** | Thứ tự vẽ theo **hàng chân** của footprint (đã là quy ước đồ trồi lên trên footprint) | — |
| Va chạm giữa nhân vật (người với người) | **Không va chạm** (đề xuất, mục 4, quyết định 1) | Không gian xã hội: va chạm người dễ gây kẹt cửa và trêu nhau |

## 3. Thiết kế

### 3.1 Lưới cờ theo ô  **[ĐỀ XUẤT: nới `grid.json`]**

Spec đã có "mảng bit chặn". Đề xuất định nghĩa rõ các bit (tên cuối do glossary quyết):

| Bit | Tên đề xuất | Ý nghĩa | Đổi lúc chạy? |
|---|---|---|---|
| 0 | `SOLID` | Chặn đi (tường, đồ chắn, ô `collision`) | Không |
| 1 | `FACE` | Hàng mặt tường: vẽ như tường, **chặn** (spec: "cả 3 hàng đều chặn") | Không |
| 2 | `DOOR` | Ô cửa/khoảng hở của một `door:<key>` (để xét khoá) | Không |
| 3 | `GATED` | Đang bị chặn tạm: zone khoá/private, area chưa mở | **Có** (theo trạng thái xóm) |
| 4 | `SEAT` | Ô ghế: nhân vật *vào* được để ngồi, các hướng khác chặn | Không |
| 5 | `SOFT` | Không chặn nhưng có vật vẽ (thảm, bãi cỏ trang trí): dành cho hiệu ứng (tiếng bước chân, chậm chân) | Không |
| 6–7 | dự phòng | | |

`SpaceSim` giữ hai lớp: **tĩnh** (build một lần từ map + đồ) và **động** (`GATED` bật/tắt khi zone khoá, area mở, đồ dời). Ô chặn hiệu lực = `SOLID | FACE | GATED`. Mở/khoá chỉ đổi lớp động: không dựng lại cả lưới.

### 3.2 Định nghĩa đồ vật (`ObjectDef`)  **[ĐỀ XUẤT]**

Hiện footprint chỉ là thuộc tính từng tile object trong Tiled. Với cách tạo bản đồ bây giờ (đặt hàng trăm vật từ sheet LimeZu), nhập tay từng cái là không bền. Đề xuất một **danh mục** ánh xạ "hình vẽ → hành vi":

```
ObjectDef {
  key           // tên Xóm (vào glossary), vd "desk-wood-2x1"
  art           // nguồn hình: tệp + vùng (sx, sy, w, h) + mặt nạ ô nếu có
  footprint     // ô chiếm tính từ đáy-trái, vd [[0,0],[1,0]]  (rỗng = không chắn)
  kind          // furniture | flat | wall-mounted | seat | tall   (gợi ý mặc định)
  flags         // SEAT, SOFT...
  interact?     // ô tương tác + hướng nhìn (ghế, bảng trắng, máy tính)
}
```

- Đặt vật = `{ def, tx, ty, z?, overrides? }`. `footprint` mặc định lấy từ `def`; **ghi đè theo từng vật** vẫn được (tương đương `footprint` trong Tiled).
- **Quy tắc mặc định khi chưa có `def`** (đang chạy trong bản thử): chân = ô thấp nhất của mỗi cột ô mà vật chiếm; **chắn**, trừ khi vật ở lớp `z > 0` (đặt trên vật khác) hoặc chân nằm trên tường/hàng mặt tường (đồ treo tường). Ghi đè bằng nút **Va chạm** (tự động → chắn → không chắn).
- Gợi ý tự động: đọc kênh alpha của hình để đề xuất footprint (hàng dưới cùng có pixel đặc rộng bao nhiêu ô) — người làm map chỉ cần sửa chỗ sai.

### 3.3 Di chuyển (`SpaceSim`)

- Hộp 20×12 px ở chân (đã chốt). Mỗi tick: dời theo X, kiểm các ô hộp chạm; rồi dời theo Y. Chạm tường thì chỉ mất thành phần chạm → **trượt dọc tường**, không khựng.
- **Hỗ trợ lọt khe (corner nudge)  [ĐỀ XUẤT]:** nếu bị chặn nhưng chỉ lấn ≤ 6 px vào mép ô chặn và dời ngang đó sẽ lọt, tự đẩy nhẹ qua. Giải quyết "kẹt khung cửa" mà không phải mở rộng cửa. Hằng số trong `packages/core/src/rules`.
- Toàn bộ số học dùng **số nguyên (px)** để client và server ra cùng kết quả (spec yêu cầu client chạy cùng `SpaceSim`).
- Không va chạm giữa người với người (quyết định 1).

### 3.4 Bấm điểm đến (đã có trong F-WLD-02)

A\* trên lưới ô; ô được coi là đi được nếu hộp 20×12 đặt ở đó không chạm ô chặn (độ phồng tính một lần khi build, không tính mỗi truy vấn). Rút gọn đường thẳng (string-pulling) rồi đưa cho cùng bộ di chuyển 3.3, nên mọi bước vẫn do `SpaceSim` kiểm. Khi `GATED` đổi (zone vừa khoá), đường đang đi được tính lại.

### 3.5 Va chạm ≠ zone ≠ tương tác

Ba thứ tách riêng, mỗi thứ một dữ liệu:

1. **Va chạm** (lưới cờ): đi được hay không.
2. **Zone / area** (vùng, đa giác): quyền vào, âm thanh, thưởng. Không chặn bằng hình vẽ; khoá zone chỉ bật bit `GATED` ở ô `DOOR` của zone đó.
3. **Tương tác** (`interact` của `ObjectDef`): ngồi, mở bảng trắng. Dùng ô trước vật + bán kính, không dùng footprint.

→ **Chỗ ngồi (`SEAT`) và tương tác sâu thuộc "tính năng sâu"** mà commit `a8d979b` đã hoãn khỏi bản đầu: chỉ chừa chỗ trong dữ liệu (bit 4, trường `interact`), **chưa làm** ở v1.

### 3.6 Sinh dữ liệu và kiểm tra (`maps:build`)

```
layout (tường, void, cửa, zone, area) + placements (đồ đã đặt) + catalog (ObjectDef)
  └─ buildCollisionGrid()  ← hàm thuần trong packages/core (không import Tiled/DOM)
       └─ grid.json (bit tĩnh + danh sách cửa + spawn + ô theo area)
```

Kiểm tra bắt buộc khi build (lỗi chặn merge, theo mục "Không cắt đường" của spec):

| Kiểm tra | Mức |
|---|---|
| BFS từ **mọi** spawn tới được mọi `door:` và mọi ô sàn của zone | lỗi |
| Không vật chắn nào nằm đè ô cửa hoặc ô liền kề cửa (cả hai phía) | lỗi |
| Chân vật không nằm trên ô tường / ngoài nhà (trừ đồ treo tường có cờ `wall-mounted`) | lỗi |
| Hai vật chắn không chung ô chân (trừ khác lớp `z` có chủ ý) | cảnh báo |
| Ô sàn trong nhà không tới được vì đồ chắn | cảnh báo (liệt kê ô) |
| Footprint rộng bất thường so với hình (gợi ý alpha) | cảnh báo |

## 4. Các quyết định cần chủ dự án chốt

| # | Câu hỏi | Lựa chọn | Đề xuất |
|---|---|---|---|
| 1 | Nhân vật có va chạm nhau? | **A.** Không (đi xuyên). **B.** Có, đẩy nhẹ. **C.** Có, chặn cứng | **A** — Xóm là không gian xã hội đông người, B/C dễ kẹt cửa, kẹt hành lang, và dễ dùng để cản nhau |
| 2 | Hình dạng va chạm đồ vật | **A.** Theo ô (footprint ô). **B.** Hộp/đa giác tuỳ ý | **A** cho v1 — đủ cho nhìn 3/4, rẻ, dễ đồng bộ. Chừa đường thêm `shape` nếu sau này cần (ghế tròn, bàn góc xiên) |
| 3 | Danh mục `ObjectDef` | **A.** Làm ngay (placement tham chiếu `def`). **B.** Tạm dùng quy tắc mặc định + ghi đè từng vật rồi làm sau | **A** nhưng làm *sau* khi chốt bộ asset v1; trước mắt dùng B (đang chạy trong bản thử) |
| 4 | Hỗ trợ lọt khe (corner nudge) | **A.** Có (≤ 6 px). **B.** Không, chỉ dựa cửa rộng 2 ô | **A** — rẻ, tránh phải nới mọi khe |
| 5 | Chỗ ngồi/tương tác ở v1? | **A.** Chừa dữ liệu, không làm. **B.** Làm ghế ngồi cơ bản | **A** — khớp quyết định hoãn tính năng sâu |

## 5. Điều tôi thấy lệch spec trong bản dựng hiện tại (cần chủ dự án xem, chưa sửa gì)

`spec/12-world.md` §2.1: tường bắc = **1 hàng gờ + 2 hàng mặt tường, cả 3 hàng đều chặn**. Bản dựng `design/world-team-office.html` hiện vẽ mặt tường **2 ô** (nóc ở ô tường + thân ở ô sàn kế), nên chỉ có **1 hàng "thân" nằm ở ô sàn trong dữ liệu**. Hệ quả cho collision: hàng thân đó phải được đánh dấu `FACE` (chặn), không được coi là sàn. Cần chủ dự án quyết bản dựng sửa theo spec (3 hàng) hay spec đổi (2 hàng); đề xuất mặc định theo `AGENTS.md`: **sửa bản dựng cho khớp spec** trừ khi bạn quyết đổi thiết kế.

## 6. Lộ trình PR (mỗi PR một việc, contract trước code)

1. `docs(spec)`: chốt 5 quyết định trên vào `spec/_decisions.md`; cập nhật `12-world.md` §4.3/§4.7 (bit cờ, `ObjectDef`), glossary (tên mới).
2. `feat(protocol)`: schema zod cho `ObjectDef`, placement, `grid.json`.
3. `feat(core)`: `buildCollisionGrid`, bước di chuyển (trượt, lọt khe), A\*; **test dùng số lấy từ spec** (20×12, 128 px/s, tick 15 Hz).
4. `feat(world)`: nạp lưới, lớp động `GATED`, từ chối bước sai.
5. `feat(web)`: client chạy cùng `SpaceSim` để dự đoán.
6. `feat(db)`/`feat(api)`: chỉ nếu đồ người chơi đặt cần lưu footprint.

## 7. Số liệu trên bản đồ hiện tại (để thấy quy mô, đo bằng quy tắc mặc định của bản thử)

- 145 vật đã đặt: **121 tự động chắn, 24 không chắn** (đồ treo tường hoặc đặt lớp trên); chiếm **142 ô chắn**.
- 8/8 cửa (`door:`) vẫn tới được từ điểm xuất hiện (21,18). **2 ô trong pantry không còn tới được** vì vật chắn: (3,30) và (5,30).
- Chưa đo: kẹt cục bộ (lối < 2 ô), ảnh hưởng của khu chưa mở lên đường đi.
