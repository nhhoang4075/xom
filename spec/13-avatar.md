# 13 · Nhân vật (Avatar) ghép lớp

> Phạm vi: hình và hoạt ảnh của avatar, các lớp diện mạo (`Look`, `LookLayer`, `LookPart`), catalog đồ mặc (`wearable`), cách ghép lớp trong Phaser 4.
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
| Hộp va chạm (chân) | 10 × 6 | 28 × 14, chủ dự án chốt 30/11/2026 sau khi thử trong prototype (`12-world.md` §3): `body.setSize(28, 14).setOffset(2, 50)` |
| Vùng mũ, tóc cao | y 0 → 4 | Được phép, không tràn khung |

Không có khung quá cỡ ở v1. Món không vừa 16 × 32 thì vẽ lại cho vừa.

## 2. Hướng và hoạt ảnh

Hướng theo `DIRS`: `down`, `left`, `right`, `up` (đúng thứ tự này trong spritesheet).

| Hoạt ảnh | Hướng | Số khung | Tốc độ | Lặp | Dùng khi | Ưu tiên |
|---|---|---|---|---|---|---|
| `idle` | 4 | 4 | 4 khung/giây | có | Đứng yên (thở nhẹ 1 px) | P0 |
| `walk` | 4 | 6 | 10 khung/giây | có | Đang di chuyển | P0 |
| `sit` | 4 | 2 | 2 khung/giây | có | Đứng trên ô ghế (thuộc tính `seat` của đồ) | P1 |
| `wave` | `down` | 4 | 8 khung/giây | không | Đi kèm emote 👋 | P1 |

> **TODO(spec/13 §2): `sit` và `wave` chưa vẽ được.** Bộ nhân vật hiện có (§4, §9) chỉ có hình ở hàng 0, 1, 3 (`idle`) và 4, 5, 7 (`walk`); hàng `right` (2, 6) để trống vì lật từ hàng `left`; hàng 8 đến 12 (`sit`, `wave`) **trống ở cả ba lớp**. Bảng trên giữ nguyên làm thiết kế: người vẽ phải vẽ hàng 8 đến 12 cho `body`, `outfit` và `hair` trước khi `sit` hoặc `wave` có thể chạy. Cho đến lúc đó hai hoạt ảnh này không hiện hình thân.

- **Nói chuyện** không có hoạt ảnh thân: vẽ vòng sáng ở chân (xem `12-world.md` mục 6), để mọi lớp không phải vẽ thêm khung.
- **Biểu cảm** (Emote) là biểu tượng trên đầu, không phải hoạt ảnh thân.
- Nhún khi đi (bob) áp cho mọi lớp như nhau: `walk` khung 1–6 dịch thân xuống `[0, 1, 0, 0, 1, 0]` px nét; `idle` khung 1–4: `[0, 0, 1, 1]`. Lớp nào cũng vẽ đúng độ dịch này, nếu không tóc sẽ "trôi".
- Ở mức zoom `mid` có thể chỉ phát khung 1 và 4 của `walk`; ở `far` avatar là chấm (`12-world.md` mục 6).

## 3. Bố cục spritesheet chuẩn

Mỗi lớp (mỗi kiểu và mỗi biến thể màu, §4, §5) là **một file PNG cùng bố cục**: 6 cột × 13 hàng khung.

| Hàng | Hoạt ảnh | Hướng | Số khung dùng (cột) | Có hình trong bộ hiện tại |
|---|---|---|---|---|
| 0 | idle | down | 4 | có |
| 1 | idle | left | 4 | có |
| 2 | idle | right | 4 | không (lật từ hàng 1) |
| 3 | idle | up | 4 | có |
| 4 | walk | down | 6 | có |
| 5 | walk | left | 6 | có |
| 6 | walk | right | 6 | không (lật từ hàng 5) |
| 7 | walk | up | 6 | có |
| 8 | sit | down | 2 | không (TODO §2) |
| 9 | sit | left | 2 | không (TODO §2) |
| 10 | sit | right | 2 | không (lật từ hàng 9, TODO §2) |
| 11 | sit | up | 2 | không (TODO §2) |
| 12 | wave | down | 4 | không (TODO §2) |

- Kích thước file nguồn: 96 × 416 nét; sau build ×2: 192 × 832 px. Khung thừa để trong suốt.
- Chỉ số khung Phaser = `hàng × 6 + cột`.
- **Lật hướng phải**: mọi file để trống hàng `right` (2, 6, 10); lúc ghép, hàng `left` được lật ngang từng khung vào hàng `right` (`mirrorRightRows` trong `packages/world-view/src/look/bake.ts`). Không có món đặt cờ không lật: món không đối xứng (rẽ ngôi tóc) hiện lật theo.
- **Không có phần sau** (`-back`): tóc và trang phục là một ảnh duy nhất mỗi lớp, vẽ sau thân (§4).

## 4. Lớp và thứ tự vẽ

`LOOK_LAYERS` = `body`, `outfit`, `hair` (thứ tự vẽ từ dưới lên).

| Lớp | Ý nghĩa | Bắt buộc | Biến thể màu |
|---|---|---|---|
| `body` | Thân trần **kèm mắt** trong một lớp (đầu, cổ, tay, chân). Ba tông da là ba kiểu `body_01` đến `body_03` | có | không |
| `outfit` | Trang phục nguyên bộ (áo, quần, giày, phụ kiện nằm trong cùng một ảnh), vẽ sẵn màu | có | có |
| `hair` | Kiểu tóc, vẽ sẵn màu | không (đầu trọc: `null`) | có |

Một món trong catalog là một **kiểu** (`itemKey`: `body_01`, `outfit_05`, `hair_12`); mỗi kiểu của `outfit` và `hair` có các **biến thể màu** (`variant`: `"01"`, `"02"` …), mỗi biến thể là một file ảnh riêng (§5).

Thứ tự vẽ (dưới → trên), giống nhau cho mọi hướng; khác biệt theo hướng nằm sẵn trong hình của từng hàng:

| # | Vẽ | Ví dụ khác biệt theo hướng |
|---|---|---|
| 1 | `body` | Mắt nằm sẵn trong ảnh thân, khác nhau theo hướng như hình của từng hàng |
| 2 | `outfit` | Vạt áo, tay áo, ống quần che phần thân tương ứng |
| 3 | `hair` | Hàng `up`: tóc phủ cả gáy |

**Ràng buộc để mọi lớp khớp khung**:
1. Cùng bố cục 6 × 13, cùng khung 16 × 32, cùng điểm neo (§1, §3).
2. Theo đúng bảng nhún (§2): mọi lớp dịch cùng một lượng ở cùng một khung, nếu không tóc sẽ "trôi".
3. Không có màu khoá: màu của từng biến thể do ảnh quyết định (§5).
4. Chỉ vẽ hàng 0, 1, 3, 4, 5, 7 ở bộ hiện tại; hàng khác để trong suốt (§2, §3).
5. `bun run assets:build` dừng khi một file nguồn không phải 96 × 416; test `packages/world-view/test/look/catalog-art.test.ts` (chạy khi có `assets-private/avatars`) kiểm tra catalog khớp đúng danh sách file, mọi file 96 × 416, và chỉ các hàng ở §3 có hình.

## 5. Biến thể màu (không đổi màu lúc chạy)

**Không có palette swap.** Bản gốc của mục này (dải màu khoá, đổi màu bằng `getImageData`) đã được thay: bộ nhân vật chủ dự án vẽ trong Sprite Lab không có dải màu khoá, nên mỗi màu là một file ảnh vẽ sẵn (`_decisions.md`, 02/12/2026).

| Lớp | Số kiểu | Biến thể mỗi kiểu | Số file |
|---|---|---|---|
| `body` | 3 (`body_01` đến `body_03`) | không | 3 |
| `outfit` | 12 | 3 đến 10 | 53 |
| `hair` | 24 | 7 | 168 |

- Số liệu là số file thật trong `assets-private/avatars/` ngày 02/12/2026; catalog `packages/core/src/catalog/wearables.ts` và test `catalog-art.test.ts` giữ chúng khớp nhau. Số thứ tự kiểu có chỗ trống (ví dụ `outfit_06`, `hair_05`, `hair_22` không có): số là số trong bộ nguồn, không đánh lại.
- Biến thể đánh số `"01"`, `"02"` … liên tục từ `"01"` trong mỗi kiểu. `variant` là chuỗi hai chữ số.
- Ghép lớp chỉ tải đúng file của Look đang cần (§8), nên thêm biến thể không làm nặng người không dùng.
- Kết quả ghép cache theo `lookKey` (§6); mỗi lớp đã lật hàng phải cache theo tên file (một file là một kiểu và một biến thể).

## 6. `Look`: dữ liệu diện mạo

Lưu ở `users.look` (jsonb), gửi trong snapshot và khi đổi. Schema zod: `Look` và `LookPart` trong `packages/protocol/src/primitives.ts`. `{}` trong `users.look` nghĩa là chưa chọn (onboarding).

```ts
type LookPart = { itemKey: string; variant: string }; // variant: số biến thể của kiểu, "01", "02" … (§5)
type Look = {
  body: { itemKey: string }; // không có variant: ba tông da là ba kiểu body_01 … body_03
  outfit: LookPart;
  hair: LookPart | null; // null: đầu trọc
};
```

Ví dụ:

```json
{
  "body": { "itemKey": "body_02" },
  "outfit": { "itemKey": "outfit_01", "variant": "03" },
  "hair": { "itemKey": "hair_02", "variant": "05" }
}
```

| Quy tắc | Chi tiết |
|---|---|
| Kiểm tra ở server | Mỗi phần: món tồn tại, `kind: 'wearable'`, `layer` khớp tên trường, `variant` có trong món (món `body` không có `variant`); món `price > 0` phải có trong `user_items` của user. Sai thì thay bằng mặc định của lớp đó và trả lỗi. Luật thuần: `checkLook` trong `packages/core/src/rules/look.ts`; đọc `users.look` ra Look hợp lệ: `lookOf` trong `packages/services/src/users/look.ts` |
| Giá | Mọi món hiện có `price: 0`; chủ dự án sẽ đặt giá sau (`_decisions.md`, 02/12/2026) |
| Mặc định khi tạo tài khoản | Mỗi lớp chọn một kiểu miễn phí và một biến thể theo hash `userId` (`fnv1a("userId:lớp")`, `fnv1a("userId:lớp:variant")`), để đám đông không giống hệt nhau; `hair` mặc định luôn có tóc; người dùng sửa ở màn hình Diện mạo |
| Mua đồ | Mua món `wearable` bằng ví Xu cá nhân → `user_items`; **mua một lần, dùng mọi biến thể màu** của kiểu đó (đề xuất) |
| Gửi qua mạng | Look đi kèm avatar trong snapshot; khi đổi, world phát cho cả space (tên message do `04-realtime.md` chốt). Không gửi Look trong delta mỗi tick |
| Khoá cache | `lookKey = "look:" + fnv1a(JSON chuẩn hoá của Look)`. Hai người cùng Look dùng chung texture |
| Món bị gỡ khỏi catalog | Không xoá `itemKey` (khoá ổn định mãi mãi); đánh dấu `retired: true`, người đã có vẫn mặc được, không bán nữa. Lần đổi bộ nhân vật 02/12/2026 áp dụng đúng luật này cho mọi món cũ: migration `0014` đánh dấu chúng `retired` và chuyển sang lớp mới gần nhất (không xoá hàng nào) |

## 7. Catalog ban đầu

Số lượng (chi tiết từng món ở `wearables.ts`; cách đếm file ở §5):

| Lớp | Số kiểu | Biến thể màu mỗi kiểu | Số file sheet | Giá (Xu) |
|---|---|---|---|---|
| `body` | 3 (ba tông da) | không | 3 | 0 |
| `outfit` | 12 | 3 đến 10 | 53 | 0 |
| `hair` | 24 | 7 | 168 | 0 |

Tổng v1: 39 kiểu, 224 file sheet (đã vẽ). Mọi món miễn phí cho đến khi chủ dự án đặt giá; bản đề xuất cũ (8 lớp, 49 món, giá 40–200 Xu) không còn áp dụng. Tham chiếu giá khi đặt: phiên tập trung 1 Xu/5 phút ≈ 12 Xu/giờ (`_decisions.md`). Cân bằng lại sau beta.

## 8. Ghép lớp lúc chạy (Phaser 4)

```
Look ──► lookKey ──► đã có texture? ──có──► sprite.setTexture(lookKey)
                         │ không
                         ▼
          tải sheet từng lớp (cache ImageBitmap theo file)
          lật hàng left → right cho từng lớp (cache theo file)
          vẽ lần lượt tối đa 3 bước (mục 4) vào canvas 192 × 832
          textures.addSpriteSheet(lookKey, canvas, { frameWidth: 32, frameHeight: 64 })
          tạo 13 anim `${lookKey}:walk-down`…
```

| Quy tắc | Giá trị (đề xuất) |
|---|---|
| Một avatar = một `Sprite` | Không dùng Container 3 sprite (3 lần draw, 3 lần cập nhật anim) |
| Hàng đợi ghép | Tối đa 2 Look mỗi khung hình; trong lúc chờ hiện hình mặc định (dáng xám). Thiếu một sheet thì avatar giữ dáng xám và ghi một dòng báo tên file |
| Texture dùng chung | Đếm tham chiếu theo `lookKey`; hết người dùng 60 giây thì `textures.remove` và xoá anim |
| Bộ nhớ | 192 × 832 × 4 B ≈ 0,64 MB mỗi Look; 50 Look ≈ 32 MB GPU. Nếu cần: gom vào trang `DynamicTexture` 2048 × 2048 (20 Look mỗi trang) để batch tốt hơn |
| Thời gian ghép | ~2–5 ms mỗi Look trên laptop tầm trung (đo lại); có thể chuyển sang `OffscreenCanvas` trong worker sau |
| Lọc | `pixelArt: true`: nearest. Sheet đã phóng ×2 ở build, không phóng lúc chạy |
| Toàn cảnh | Không dùng texture Look; dùng chấm chung |
| Màn hình Diện mạo (React) | Dùng cùng hàm ghép (thuần canvas, đặt ở `packages/world-view/src/look/bake.ts`), vẽ xem trước bằng canvas 2D, không cần Phaser |

Hàm ghép là canvas thuần, không phụ thuộc Phaser, để dùng cho cả bản xem trước, màn hình Diện mạo và thẻ chia sẻ (Recap).

## 9. Asset: tên file, nơi để, license

| Thứ | Đường dẫn |
|---|---|
| Sheet nguồn (nét 16) | `assets-private/avatars/<layer>/<layer>-XX-YY.png` (`XX` số kiểu, `YY` số biến thể; `body` không có `YY`: `body/body-01.png`) |
| Bảng liệt kê | `assets-private/avatars/manifest.json` (khung 16 × 32, 6 cột × 13 hàng, từng file: lớp, khoá, nguồn, kiểu, biến thể) |
| Sheet đã build (×2) | `apps/web/public/world/avatars/<layer>/<layer>-XX-YY.png` (dev); R2: `avatars/<layer>/<layer>-XX-YY.png` |
| Biểu tượng emote | Từ bộ biểu tượng UI (`10-ui.md`) |

- Tên file = `itemKey` đổi `_` thành `-`, thêm `-YY` (ví dụ `hair_26` biến thể `07` → `hair/hair-26-07.png`). **Một file mỗi kiểu và mỗi biến thể màu**: màu không đổi lúc chạy (§5).
- License: bộ lớp lấy từ LimeZu Character Generator (`Body_XX`, `Outfit_XX_YY`, `Hairstyle_XX_YY`) và sửa bằng Sprite Lab thuộc license LimeZu (dùng và sửa được, **không phân phối file gốc**, **ghi công**). Vì vậy `assets-private/` không nằm trong repo công khai. Lớp nhóm tự vẽ từ đầu ghi tác giả trong `ASSETS-CREDITS.md`. Không trộn lớp LPC (CC-BY-SA/GPL).
- Mỗi món trong `wearables.ts` có trường `source: 'limezu' | 'xom'` để lập trang Ghi công tự động (bộ hiện tại: `limezu`).

## 10. Dáng người (đã chốt) và việc chờ bộ trả phí

**Đã chốt (18/10/2026):** dáng "Cao hơn" = chân +2 px, thân +1 px so với nhân vật gốc LimeZu (cao 22–23 → 25–26 px nét), cùng lượng ở cả 4 hướng. Viền đều một màu `#3a3a50` (màu viền tile tường LimeZu).

Công cụ và dữ liệu đang có:

| Thứ | Ở đâu |
|---|---|
| Thuật toán kéo dài (chèn hàng, viền đều, gộp viền dưới 2 px, sải chân ngang dạt chéo) | `design/reshape.js` |
| Sprite Lab: so sánh trước/sau, sửa pixel từng khung, lật Trái → Phải, xuất/nhập JSON | `design/sprite-lab.html` (mở qua http) |
| Bản Alex chủ dự án đã sửa tay (22 khung, mức `2,1,1`) | `assets-private/sprite-edits/alex-l2-t1-outline.json` (không vào repo: chứa pixel LimeZu) |

Ghi chú từ lần sửa tay: form người (tỉ lệ, chân, tay) đã đúng ý; áo có hoạ tiết (caro của Alex, quay lưng) thì tự động không làm đẹp được, **trang phục sẽ vẽ lại bằng tay** trên form người chuẩn.

**Cập nhật 02/12/2026:** bộ nhân vật đã được chủ dự án vẽ trong Sprite Lab (`design/sprite-lab.html`, `design/reshape.js`) thành ba lớp `body`, `outfit`, `hair` vẽ sẵn màu (§4, §5). Các bước 1 đến 5 dưới đây là kế hoạch cũ (8 lớp, đổi màu theo dải khoá), không còn áp dụng; giữ lại làm lịch sử. Lý do và cái giá: `_decisions.md`, mục "Nhân vật gồm ba lớp vẽ sẵn màu".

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
| 02/12/2026 | Viết lại §1 đến §9 theo bộ nhân vật Sprite Lab: ba lớp `body`, `outfit`, `hair` vẽ sẵn màu, không còn đổi màu theo dải khoá (§4, §5); `Look` mới (§6); catalog thật 39 kiểu, 224 file, giá 0 (§7); tên file `<layer>-XX-YY.png` (§9); hàng `right` để trống và lật, hàng `sit`, `wave` chưa vẽ (TODO §2, §3). Chủ dự án quyết, xem `_decisions.md` |
