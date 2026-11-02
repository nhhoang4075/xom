# 13 · Nhân vật (Avatar) ghép lớp

> Phạm vi: hình và hoạt ảnh của avatar, các lớp diện mạo (`Look`, `LookLayer`), catalog đồ mặc (`wearable`), cách ghép lớp trong Phaser 4.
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
| Hộp va chạm (chân) | 10 × 6 | 20 × 12: `body.setSize(20, 12).setOffset(6, 52)` |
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
- **Lật hướng phải** (đề xuất): nếu lớp có `mirrorRight: true` (mặc định), người vẽ để trống hàng `right`; lúc ghép, hàng `left` được lật ngang vào hàng `right`. Món không đối xứng (túi đeo một bên, rẽ ngôi tóc) đặt `mirrorRight: false` và vẽ đủ.
- **Phần sau**: lớp có phần nằm sau thân (tóc dài khi nhìn xuống, ba lô khi nhìn xuống) có thêm file `-back.png` cùng bố cục, vẽ trước thân.

## 4. Lớp và thứ tự vẽ

`LOOK_LAYERS` = `body`, `skin`, `eyes`, `hair`, `top`, `bottom`, `shoes`, `accessory`.

| Lớp | Có ảnh riêng? | Ý nghĩa | Bắt buộc |
|---|---|---|---|
| `body` | có | Dáng người (đầu, cổ, tay, chân) vẽ bằng màu khoá da | có |
| `skin` | **không** | Tông da: chỉ là bảng màu áp lên `body` | có |
| `eyes` | có | Kiểu mắt, đổi màu tròng | có |
| `hair` | có (+ `-back` tuỳ kiểu) | Kiểu tóc, đổi màu tóc | không (đầu trọc/đội mũ) |
| `top` | có | Áo; `fullBody: true` = váy liền, áo dài (che phần `bottom`) | có |
| `bottom` | có | Quần, váy | có, trừ khi `top` là `fullBody` |
| `shoes` | có | Giày, dép | không |
| `accessory` | có (+ `-back` tuỳ món) | Kính, tai nghe, mũ, ba lô, khăn… (v1: một món) | không |

Thứ tự vẽ (dưới → trên), giống nhau cho mọi hướng; khác biệt theo hướng nằm sẵn trong hình của từng hàng:

| # | Vẽ | Ví dụ khác biệt theo hướng |
|---|---|---|
| 1 | `hair` phần sau (`-back`) | Tóc dài thấy sau vai khi `down`; hàng `up` để trống (tóc phần trước đã che) |
| 2 | `accessory` phần sau (`-back`) | Ba lô khi `down`/`left`/`right` |
| 3 | `body` (đã áp màu `skin`) | |
| 4 | `eyes` | Hàng `up` trống |
| 5 | `shoes` | |
| 6 | `bottom` | Ống quần che cổ giày |
| 7 | `top` | Vạt áo phủ cạp quần; tay áo |
| 8 | `hair` phần trước | Hàng `up`: tóc phủ cả gáy |
| 9 | `accessory` phần trước | Kính chỉ có ở `down`/`left`/`right`; ba lô ở `up` nằm đây |

**Ràng buộc để mọi lớp khớp khung**:
1. Cùng bố cục 6 × 13, cùng khung 16 × 32, cùng điểm neo.
2. Theo đúng bảng nhún (mục 2) và vị trí đầu, thân, chân của khung mẫu `assets-private/avatars/_template/body-guide.png` (đề xuất: nhóm vẽ từ `body` mặc định).
3. Chỉ dùng màu khoá (mục 5) cho phần đổi màu; chi tiết không đổi màu (khoá kéo, viền) dùng màu thường.
4. Viền ngoài nhân vật `#3a3a50` (một màu, mã `000`), không phải màu khoá (`_decisions.md`, 03/11/2026).
5. `maps:build` (hoặc `avatars:build`) kiểm tra kích thước file, khung trống ở hàng bắt buộc, màu lạ ngoài bảng cho phép.

## 5. Đổi màu (palette swap)

Mỗi kênh đổi màu có một **dải khoá** 4 sắc (sáng → đậm). Dải khoá trùng biến thể mặc định, nên ảnh nguồn nhìn bình thường trong Aseprite.

| Kênh | Dùng ở lớp | Dải khoá (đề xuất) | Số biến thể |
|---|---|---|---|
| `skin` | `body` | `#ffe0c7 #f2c09b #d99a74 #b0714f` | 8 tông |
| `hair` | `hair`, lông mày ở `eyes` | `#7a5a48 #5c4033 #43302a #2e211d` | 10 màu |
| `iris` | `eyes` | `#5c4033` (1 sắc) | 5 màu |
| `primary` | `top`, `bottom`, `shoes`, `accessory` | `#8fb3e0 #6b93c9 #4f76ad #3a5785` | 10 màu |
| `secondary` | như trên (viền, sọc, đế giày) | `#f2f2f2 #d6d6d6 #b3b3b3 #8a8a8a` | cố định theo biến thể món |

- Bảng màu cụ thể: `SKIN_TONES`, `HAIR_COLORS`, `IRIS_COLORS`, `CLOTH_COLORS` trong `wearables.ts`.
- Cách thay: lúc ghép, đọc `getImageData` của lớp, thay đúng từng màu khoá bằng sắc tương ứng của biến thể; kết quả cache theo `itemKey + variant` (canvas đã đổi màu dùng lại cho mọi avatar cùng lựa chọn).
- Không dùng shader đổi màu ở v1: ghép một lần khi đổi đồ, không tốn mỗi khung hình.

## 6. `Look`: dữ liệu diện mạo

Lưu ở `users.look` (jsonb), gửi trong snapshot và khi đổi. Schema zod thuộc `packages/protocol` (agent protocol chốt); hình dạng đề xuất:

```ts
type LookPart = { itemKey: string; variant?: string }; // variant: khoá màu trong catalog
type Look = {
  v: 1;
  body: LookPart;
  skin: LookPart;
  eyes: LookPart;
  hair: LookPart | null;
  top: LookPart;
  bottom: LookPart | null; // null chỉ khi top là fullBody
  shoes: LookPart | null;
  accessory: LookPart | null;
};
```

Ví dụ (mặc định):

```json
{
  "v": 1,
  "body": { "itemKey": "body_basic" },
  "skin": { "itemKey": "skin_basic", "variant": "tone_3" },
  "eyes": { "itemKey": "eyes_round", "variant": "brown" },
  "hair": { "itemKey": "hair_short", "variant": "black" },
  "top": { "itemKey": "top_tee", "variant": "blue" },
  "bottom": { "itemKey": "bottom_jeans", "variant": "navy" },
  "shoes": { "itemKey": "shoes_sneakers", "variant": "white" },
  "accessory": null
}
```

| Quy tắc | Chi tiết |
|---|---|
| Kiểm tra ở server | Mỗi phần: món tồn tại, `kind: 'wearable'`, `layer` khớp tên trường, `variant` có trong món; món `price > 0` phải có trong `user_items` của user. Sai thì thay bằng mặc định của lớp đó và trả lỗi |
| Mặc định khi tạo tài khoản | Chọn ngẫu nhiên trong các món miễn phí (theo hash `userId`) để đám đông không giống hệt nhau; người dùng sửa ở màn hình Diện mạo |
| Mua đồ | Mua món `wearable` bằng ví Xu cá nhân → `user_items`; **mua một lần, dùng mọi biến thể màu** (đề xuất) |
| Gửi qua mạng | Look đi kèm avatar trong snapshot; khi đổi, world phát cho cả space (tên message do `04-realtime.md` chốt). Không gửi Look trong delta mỗi tick |
| Khoá cache | `lookKey = "look:" + fnv1a(JSON chuẩn hoá của Look)`. Hai người cùng Look dùng chung texture |
| Món bị gỡ khỏi catalog | Không xoá `itemKey` (khoá ổn định mãi mãi); đánh dấu `retired: true`, người đã có vẫn mặc được, không bán nữa |

## 7. Catalog ban đầu (đề xuất)

Số lượng (chi tiết từng món ở `wearables.ts`):

| Lớp | Miễn phí | Mua bằng Xu | Biến thể màu | Giá (Xu) |
|---|---|---|---|---|
| `body` | 2 dáng | — | — | 0 |
| `skin` | 1 món, 8 tông | — | 8 | 0 |
| `eyes` | 3 kiểu | 1 kiểu | 5 màu tròng | 0 · 40 |
| `hair` | 6 kiểu | 6 kiểu | 10 màu | 0 · 60–120 |
| `top` | 4 kiểu | 7 kiểu | 10 màu (một số món màu cố định) | 0 · 50–180 |
| `bottom` | 3 kiểu | 3 kiểu | 10 màu | 0 · 50–90 |
| `shoes` | 2 kiểu | 3 kiểu | 10 màu | 0 · 40–80 |
| `accessory` | — | 8 món | tuỳ món | 40–200 |

Tham chiếu giá: phiên tập trung 1 Xu/5 phút ≈ 12 Xu/giờ (`_decisions.md`), nên món thường 40–90 Xu ≈ một buổi; món hiếm 150–200 Xu ≈ một tuần đều đặn. Cân bằng lại sau beta.

Tổng v1: 49 món, ~ 30 file sheet cần vẽ (skin không có file; lật hướng phải giảm ~1/4 công).

## 8. Ghép lớp lúc chạy (Phaser 4)

```
Look ──► lookKey ──► đã có texture? ──có──► sprite.setTexture(lookKey)
                         │ không
                         ▼
          tải sheet từng lớp (cache ImageBitmap theo file)
          đổi màu theo variant (cache canvas theo itemKey+variant)
          vẽ lần lượt 9 bước (mục 4) vào canvas 192 × 832
          lật hàng left → right cho lớp mirrorRight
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
| Lọc | `pixelArt: true`: nearest. Sheet đã phóng ×2 ở build, không phóng lúc chạy |
| Toàn cảnh | Không dùng texture Look; dùng chấm chung |
| Màn hình Diện mạo (React) | Dùng cùng hàm ghép (thuần canvas, đặt ở `packages/world-view/src/look/bake.ts`), vẽ xem trước bằng canvas 2D, không cần Phaser |

Hàm ghép là canvas thuần, không phụ thuộc Phaser, để dùng cho cả bản xem trước, màn hình Diện mạo và thẻ chia sẻ (Recap).

## 9. Asset: tên file, nơi để, license

| Thứ | Đường dẫn (đề xuất) |
|---|---|
| Sheet nguồn (nét 16) | `assets-private/avatars/<layer>/<item-key-kebab>.png` |
| Phần sau | `assets-private/avatars/<layer>/<item-key-kebab>-back.png` |
| Sheet đã build (×2) | R2: `avatars/<layer>/<item-key-kebab>.png` |
| Khung mẫu cho người vẽ | `assets-private/avatars/_template/body-guide.png` |
| Biểu tượng emote | Từ bộ biểu tượng UI (`10-ui.md`) |

- `<item-key-kebab>` = `itemKey` đổi `_` thành `-` (ví dụ `hair_bob` → `hair/hair-bob.png`). **Một file mỗi kiểu**, không một file mỗi màu (màu do palette swap). Ví dụ `hair-bob-brown.png` trong glossary không áp dụng cho nhân vật (xem Đề xuất glossary trong báo cáo).
- License: lớp lấy hoặc sửa từ LimeZu Character Generator thuộc license LimeZu (dùng và sửa được, **không phân phối file gốc**, **ghi công**). Vì vậy `assets-private/` không nằm trong repo công khai. Lớp nhóm tự vẽ từ đầu ghi tác giả trong `ASSETS-CREDITS.md`. Không trộn lớp LPC (CC-BY-SA/GPL).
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
