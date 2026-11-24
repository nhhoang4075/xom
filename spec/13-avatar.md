# 13 · Nhân vật (Avatar) ghép lớp

> Phạm vi: hình và hoạt ảnh của avatar, các lớp diện mạo (`Look`, `LookLayer`: thân, tóc, trang phục gộp, phụ kiện), catalog đồ mặc (`wearable`), cách ghép lớp trong Phaser 4.
> Phong cách chung (pixel art nét 16, hiển thị 32, góc 3/4) và lý do chọn: `12-world.md` mục 1.
> Catalog dạng code: `packages/core/src/catalog/wearables.ts`. Bản xem trước: `design/world-preview.html` (mục "Nhân vật ghép lớp").

## 1. Khung hình

| Mục | Nét vẽ (nguồn) | Thế giới (sau build ×2) |
|---|---|---|
| Khung (frame) | 16 × 32 | 32 × 64 |
| Điểm neo | Giữa chân: (8, 31) | `setOrigin(0.5, 1)` |
| Vị trí avatar `x, y` | — | Trùng điểm neo (giữa chân) |
| Phần nhìn thấy | ~ y 4 → 31 (27 px), rộng ~ 10–12 px | ~ 54 px cao (~1,7 ô) |
| Đầu | x 3–12, y 5–15 (10 × 11) | Đầu to, ~ 2,7 đầu chiều cao |
| Hộp va chạm (chân) | 10 × 6 | **Tạm** 20 × 12 (chưa đo, chốt sau khi thử; `12-world.md` §3): `body.setSize(20, 12).setOffset(6, 52)` |
| Vùng mũ, tóc cao | y 0 → 4 | Được phép, không tràn khung |

Không có khung quá cỡ ở v1. Món không vừa 16 × 32 thì vẽ lại cho vừa.

## 2. Hướng và hoạt ảnh

Hướng theo `DIRS`: `down`, `left`, `right`, `up` (đúng thứ tự này trong spritesheet).

| Hoạt ảnh | Hướng | Số khung | Tốc độ | Lặp | Dùng khi | Ưu tiên |
|---|---|---|---|---|---|---|
| `idle` | 4 | 6 | 4 khung/giây | có | Đứng yên (thở nhẹ 1 px) | P0 |
| `walk` | 4 | 6 | 10 khung/giây | có | Đang di chuyển | P0 |
| `sit` | 4 | 2 | 2 khung/giây | có | Đứng trên ô ghế (thuộc tính `seat` của đồ) | P1 |
| `wave` | `down` | 4 | 8 khung/giây | không | Đi kèm emote 👋 | P1 |

- **Bản đầu (v1)** chỉ làm `idle` và `walk`; `sit` và `wave` để bản sau (hàng 8–12 của sheet để trống, xem `_decisions.md`).
- **Nói chuyện** không có hoạt ảnh thân: vẽ vòng sáng ở chân (xem `12-world.md` mục 6), để mọi lớp không phải vẽ thêm khung.
- **Biểu cảm** (Emote) là biểu tượng trên đầu, không phải hoạt ảnh thân.
- Nhún khi đi (bob) áp cho mọi lớp như nhau: `walk` khung 1–6 dịch thân xuống `[0, 1, 0, 0, 1, 0]` px nét; `idle` khung 1–6: `[1, 1, 0, 0, 1, 1]` (đo từ đỉnh đầu của sheet LimeZu, xem `_decisions.md`). Lớp nào cũng vẽ đúng độ dịch này, nếu không tóc sẽ "trôi".
- Ở mức zoom `mid` có thể chỉ phát khung 1 và 4 của `walk`; ở `far` avatar là chấm (`12-world.md` mục 6).

## 3. Bố cục spritesheet chuẩn

Mỗi lớp là **một file PNG cùng bố cục**: 6 cột × 13 hàng khung.

| Hàng | Hoạt ảnh | Hướng | Số khung dùng (cột) |
|---|---|---|---|
| 0 | idle | down | 6 |
| 1 | idle | left | 6 |
| 2 | idle | right | 6 |
| 3 | idle | up | 6 |
| 4 | walk | down | 6 |
| 5 | walk | left | 6 |
| 6 | walk | right | 6 |
| 7 | walk | up | 6 |
| 8 | sit | down | 2 |
| 9 | sit | left | 2 |
| 10 | sit | right | 2 |
| 11 | sit | up | 2 |
| 12 | wave | down | 4 |

- Kích thước file nguồn: 96 × 416 nét; sau build ×2: 192 × 832 px. Khung thừa để trong suốt.
- Chỉ số khung Phaser = `hàng × 6 + cột`.
- **Lật hướng phải** (chốt 03/11/2026): hàng `right` của mọi file để trống; lúc ghép, hàng `left` được lật ngang vào hàng `right`. `mirrorRight: false` (vẽ đủ hàng `right`) dành cho món không đối xứng ở bản sau; v1 không có món nào.
- **Phần sau** (`-back.png`): v1 không có; tóc, trang phục đều một file. Để dành cho tóc dài và ba lô ở bản sau.

## 4. Lớp và thứ tự vẽ

`LOOK_LAYERS` = `body`, `hair`, `outfit`, `accessory` (chốt 03/11/2026, xem `_decisions.md`; trước đó là 8 lớp `body`, `skin`, `eyes`, `hair`, `top`, `bottom`, `shoes`, `accessory`).

| Lớp | Có ảnh riêng? | Ý nghĩa | Bắt buộc |
|---|---|---|---|
| `body` | có | Thân trần gồm đầu, cổ, tay, chân **và mắt**. Mỗi file là một tông da: 3 file `body_01`…`body_03` (không có lớp `skin`, `eyes` riêng) | có |
| `hair` | có | Kiểu tóc; mỗi màu là một file riêng | không (đầu trọc/đội mũ) |
| `outfit` | có | Trang phục gộp áo, quần, giày thành **một lớp**; mỗi kiểu một file cho từng màu | có |
| `accessory` | có | Kính, tai nghe, mũ, ba lô, khăn…; v1 chưa có asset, `Look.accessory` luôn `null` | không |

Thứ tự vẽ (dưới → trên), giống nhau cho mọi hướng; khác biệt theo hướng nằm sẵn trong hình của từng hàng:

| # | Vẽ | Ví dụ khác biệt theo hướng |
|---|---|---|
| 1 | `body` | |
| 2 | `outfit` | Vạt áo phủ cạp quần; ống quần che cổ giày; tay áo |
| 3 | `hair` | Hàng `up`: tóc phủ cả gáy |
| 4 | `accessory` | Kính chỉ có ở `down`/`left`/`right`; ba lô ở `up` nằm đây |

Bản sau thêm `-back` (vẽ trước thân) cho tóc dài và ba lô thì thêm hai bước đầu như bản trước của mục này; v1 không có.

**Ràng buộc để mọi lớp khớp khung**:
1. Cùng bố cục 6 × 13, cùng khung 16 × 32, cùng điểm neo.
2. Theo đúng bảng nhún (mục 2) và vị trí đầu, thân, chân của thân chuẩn (`body_01`…`body_03`). Đầu cao hơn dáng gốc LimeZu 3 hàng, thân thêm 1 hàng, chân +2 (mục 10).
3. Viền ngoài nhân vật là **một màu `#3a3a50`** (mã nghĩa pixel `000`), mọi lớp dùng chung; không có màu khoá.
4. Chỉ dùng hàng `idle` và `walk` (hàng sheet gốc 1 và 2); hàng `right` để trống (mục 3).
5. `avatars:build` (script xuất) kiểm tra kích thước file, khung trống ở hàng bắt buộc, màu lạ ngoài bảng màu của món (`design/palettes/<id>.json`).

## 5. Màu: PNG dựng sẵn từng biến thể

Chốt 03/11/2026 (`_decisions.md`): **không đổi màu lúc chạy**. Mỗi biến thể màu của một món là một file PNG dựng sẵn, nên ảnh xem trước giống hệt hình đã vẽ và duyệt.

- Nguồn: mỗi món có tờ khung dáng theo mã nghĩa pixel (`design/shapes/<id>.json`) và bảng màu (`design/palettes/<id>.json`: mã → màu, kèm `variants` là bảng màu của từng biến thể). Script xuất (`scripts/export-avatars.ts` cùng `design/code-preview.html?export=1`) dựng PNG của từng biến thể.
- `variant` trong `Look` là số thứ tự biến thể dạng chuỗi hai chữ số (`"01"`, `"02"`…), trùng đuôi tên file.
- Số biến thể: tóc 7 màu; trang phục 3–10 màu tuỳ kiểu; thân 1 (tông da chọn bằng cách chọn `body_01`…`body_03`).
- Tên màu hiện trên giao diện: `Màu 1`, `Màu 2`… ở v1 (tên đẹp là việc sau).
- Cache texture theo `lookKey` như mục 6; không còn cache canvas theo `itemKey + variant`.

## 6. `Look`: dữ liệu diện mạo

Lưu ở `users.look` (jsonb), gửi trong snapshot và khi đổi. Schema zod thuộc `packages/protocol`; hình dạng:

```ts
type LookPart = { itemKey: string; variant?: string }; // variant: số thứ tự biến thể màu, ví dụ "03"
type Look = {
  v: 1;
  body: LookPart;          // không có variant: tông da nằm ở itemKey (body_01…body_03)
  hair: LookPart | null;
  outfit: LookPart;
  accessory: LookPart | null; // v1: luôn null
};
```

Ví dụ (mặc định):

```json
{
  "v": 1,
  "body": { "itemKey": "body_01" },
  "hair": { "itemKey": "hair_01", "variant": "01" },
  "outfit": { "itemKey": "outfit_01", "variant": "01" },
  "accessory": null
}
```

| Quy tắc | Chi tiết |
|---|---|
| Kiểm tra ở server | Mỗi phần: món tồn tại, `kind: 'wearable'`, `layer` khớp tên trường, `variant` có trong món; món `price > 0` phải có trong `user_items` của user. Sai thì thay bằng mặc định của lớp đó và trả lỗi |
| Mặc định khi tạo tài khoản | Chọn ngẫu nhiên trong các món miễn phí (theo hash `userId`) để đám đông không giống hệt nhau; người dùng sửa ở màn hình Diện mạo |
| Mua đồ | Mua món `wearable` bằng ví Xu cá nhân → `user_items`; **mua một lần, dùng mọi biến thể màu** (đề xuất). Kinh tế dời sang bản sau nên v1 mọi món miễn phí |
| Gửi qua mạng | Look đi kèm avatar trong snapshot; khi đổi, world phát cho cả space (tên message do `04-realtime.md` chốt). Không gửi Look trong delta mỗi tick |
| Khoá cache | `lookKey = "look:" + fnv1a(JSON chuẩn hoá của Look)`. Hai người cùng Look dùng chung texture |
| Món bị gỡ khỏi catalog | Không xoá `itemKey` (khoá ổn định mãi mãi); đánh dấu `retired: true`, người đã có vẫn mặc được, không bán nữa |

## 7. Catalog ban đầu

Món khoá theo kiểu, màu là `variant` (mục 5). Chi tiết từng món ở `wearables.ts`; danh sách kiểu bật ở `design/outfits.json` (trang phục) và `assets-private/avatars/manifest.json` (mọi file đã xuất).

| Lớp | Miễn phí (v1) | Biến thể màu | Ghi chú |
|---|---|---|---|
| `body` | 3 thân (3 tông da): `body_01`…`body_03` | — | 3 file |
| `hair` | 24 kiểu: `hair_01`…`hair_26` trừ `05`, `22` | 7 màu mỗi kiểu | 168 file |
| `outfit` | 12 kiểu: `outfit_01`, `02`, `03`, `04`, `05`, `07`, `11`, `14`, `16`, `19`, `20`, `21` | 3–10 màu tuỳ kiểu | 53 file |
| `accessory` | chưa có | — | để bản sau |

- Tổng v1: 224 file (3 + 168 + 53), mỗi file có bản nguồn 96 × 416 và bản build ×2 192 × 832.
- **Giá (Xu)**: kinh tế dời sang bản sau (`_decisions.md`, 24/10/2026) nên v1 mọi món `price: 0`. Bản sau gán giá cho từng kiểu rồi cân bằng lại sau beta.
- Các kiểu trang phục ẩn (`06`, `09`, `12`, `13`, `17`, `18`, `26`, `27`) và nhóm hoạ tiết/đặc biệt (`08`, `10`, `15`, `22`–`25`, `28`–`33`) chưa vẽ lại cho dáng mới; làm dần ở bản sau.

## 8. Ghép lớp lúc chạy (Phaser 4)

```
Look ──► lookKey ──► đã có texture? ──có──► sprite.setTexture(lookKey)
                         │ không
                         ▼
          tải sheet từng lớp (cache ImageBitmap theo file `<layer>/<itemKey>-<variant>`)
          vẽ lần lượt 4 bước (mục 4) vào canvas 192 × 832
          lật hàng left → right vào hàng right (mục 3)
          textures.addSpriteSheet(lookKey, canvas, { frameWidth: 32, frameHeight: 64 })
          tạo 13 anim `${lookKey}:walk-down`…
```

| Quy tắc | Giá trị (đề xuất) |
|---|---|
| Một avatar = một `Sprite` | Không dùng Container 8 sprite (8 lần draw, 8 lần cập nhật anim) |
| Hàng đợi ghép | Tối đa 2 Look mỗi khung hình; trong lúc chờ hiện hình mặc định (dáng xám) |
| Texture dùng chung | Đếm tham chiếu theo `lookKey`; hết người dùng 60 giây thì `textures.remove` và xoá anim |
| Bộ nhớ | 192 × 832 × 4 B ≈ 0,64 MB mỗi Look; 50 Look ≈ 32 MB GPU. Nếu cần: gom vào trang `DynamicTexture` 2048 × 2048 (20 Look mỗi trang) để batch tốt hơn |
| Thời gian ghép | ~2–5 ms mỗi Look trên laptop tầm trung (đo lại); có thể chuyển sang `OffscreenCanvas` trong worker sau |
| Lọc | `pixelArt: true`: nearest. Sheet đã phóng ×2 ở build (`avatars-build/`), không phóng lúc chạy |
| Toàn cảnh | Không dùng texture Look; dùng chấm chung |
| Màn hình Diện mạo (React) | Dùng cùng hàm ghép (thuần canvas, đặt ở `packages/world-view/src/look/bake.ts`), vẽ xem trước bằng canvas 2D, không cần Phaser |

Hàm ghép là canvas thuần, không phụ thuộc Phaser, để dùng cho cả bản xem trước, màn hình Diện mạo và thẻ chia sẻ (Recap).

## 9. Asset: tên file, nơi để, license

| Thứ | Đường dẫn |
|---|---|
| Sheet nguồn (nét 16, 96 × 416) | `assets-private/avatars/<layer>/<item-key-kebab>[-<variant>].png`: `body/body-01.png`, `outfit/outfit-03-02.png`, `hair/hair-15-05.png` |
| Sheet đã build (×2, 192 × 832) | `assets-private/avatars-build/<layer>/…` (cùng tên); lên R2: `avatars/<layer>/…` |
| Danh sách file đã xuất | `assets-private/avatars/manifest.json` (lớp, khoá, nguồn LimeZu, kiểu, biến thể) |
| Biểu tượng emote | Từ bộ biểu tượng UI (`10-ui.md`) |

- `<item-key-kebab>` = `itemKey` đổi `_` thành `-`; thân không có đuôi biến thể. **Một file mỗi biến thể màu** (mục 5), không đổi màu lúc chạy.
- License: lớp lấy hoặc sửa từ LimeZu Character Generator thuộc license LimeZu (dùng và sửa được, **không phân phối file gốc**, **ghi công**). Vì vậy `assets-private/` không nằm trong repo công khai, và `design/.assetsignore` loại các file chứa pixel dẫn xuất khỏi bản deploy. Lớp nhóm tự vẽ từ đầu ghi tác giả trong `ASSETS-CREDITS.md`. Không trộn lớp LPC (CC-BY-SA/GPL).
- Mỗi món trong `wearables.ts` có trường `source: 'limezu' | 'xom'` để lập trang Ghi công tự động.

## 10. Dáng người (đã chốt) và việc chờ bộ trả phí

**Đã chốt (18/10/2026):** dáng "Cao hơn" = chân +2 px, thân +1 px so với nhân vật gốc LimeZu (cao 22–23 → 25–26 px nét), cùng lượng ở cả 4 hướng. Viền đều một màu `#3a3a50` (màu viền tile tường LimeZu).

Công cụ và dữ liệu đang có:

| Thứ | Ở đâu |
|---|---|
| Thuật toán kéo dài (chèn hàng, viền đều, gộp viền dưới 2 px, sải chân ngang dạt chéo) | `design/reshape.js` |
| Sprite Lab: so sánh trước/sau, sửa pixel từng khung, lật Trái → Phải, xuất/nhập JSON | `design/sprite-lab.html` (mở qua http) |
| Bản Alex chủ dự án đã sửa tay (22 khung, mức `2,1,1`) | `assets-private/sprite-edits/alex-l2-t1-outline.json` (không vào repo: chứa pixel LimeZu) |

Ghi chú từ lần sửa tay: form người (tỉ lệ, chân, tay) đã đúng ý; áo có hoạ tiết (caro của Alex, quay lưng) thì tự động không làm đẹp được, **trang phục sẽ vẽ lại bằng tay** trên form người chuẩn.

**Việc làm tiếp khi có Modern Interiors bản trả phí + Character Generator** (giao dịch itch.io đang chờ xử lý):

1. Giải nén vào `assets-private/`, kiểm tra cấu trúc lớp (Bodies, Eyes, Outfits, Hairstyles, Accessories), chuẩn hoá kích thước sheet về bố cục mục 3.
2. Đổi `reshape.js` sang chế độ nhiều lớp: tính bản đồ chèn hàng của từng khung **một lần trên lớp Bodies**, rồi áp y hệt cho mọi lớp trang phục để các lớp luôn khớp.
3. Chạy trên lớp Bodies, đối chiếu với bản Alex đã sửa (JSON ở trên) để ra **form người chuẩn** của Xóm; sửa nốt bằng Sprite Lab (thêm chế độ sửa theo lớp).
4. Trang phục: lớp trơn dùng kết quả tự động; lớp có hoạ tiết được đánh dấu tự động để vẽ lại tay; phần sửa ghép sẵn vào atlas khi build.
5. Cập nhật mục 1 (chiều cao phần nhìn thấy), mục 7 và `packages/core/src/catalog/wearables.ts` theo bộ lớp thật.

## Lịch sử thay đổi

| Ngày | Thay đổi |
|---|---|
| 17/10/2026 | v0.1: bản đầu |
| 18/10/2026 | Thêm mục 10: dáng người đã chốt, công cụ Sprite Lab, việc chờ bộ trả phí |
| 03/11/2026 | Chủ dự án chốt: 4 lớp `body`/`hair`/`outfit`/`accessory`, mắt nằm trong thân, bỏ lớp `skin`, màu là PNG dựng sẵn từng biến thể, viền `#3a3a50`, chưa có `-back`; viết lại mục 4–9 (`_decisions.md`) |
