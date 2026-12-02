# @xom/ui

Design token và component React dùng chung của Xóm. Quy tắc thiết kế đầy đủ ở [`spec/10-ui.md`](../../spec/10-ui.md); bản xem trước token ở [`design/ui-preview.html`](../../design/ui-preview.html); danh mục token và component chạy thật ở trang `/design` của `apps/web` (chỉ bản dev).

## Cấu trúc package

```
packages/ui
├── tokens/
│   ├── tokens.json         nguồn sự thật của mọi token (sửa tay)
│   ├── tokens.css          CSS variables --xom-*, sinh từ JSON (không sửa tay)
│   └── contrast.test.ts    kiểm tra tương phản WCAG AA
├── scripts/
│   ├── build-tokens.ts     tokens.json -> tokens.css
│   └── build-preview.ts    tokens.css + design/ui-preview.src.html -> design/ui-preview.html
├── src/
│   ├── index.ts            xuất mọi component (`import { Button } from "@xom/ui"`)
│   ├── <component>/        mỗi component một thư mục
│   │   ├── <component>.tsx
│   │   ├── <component>.css (chỉ khi cần; chỉ dùng token --xom-*)
│   │   ├── index.ts
│   │   └── README.md       mục đích, props, trạng thái, truy cập, token, kiểm thử
│   └── shared/             hàm và khai báo kiểu dùng chung, không phải component
└── test/
    ├── rules/              luật giữ bằng máy cho cả package
    └── <component>/        test hành vi, thư mục con trùng `src/`
```

Component hiện có: `button`, `badge`, `card`, `field`, `toast`. Chỉ đưa vào đây nguyên tố **không biết khái niệm của Xóm** (nút, ô nhập, thẻ...). Thứ có tên riêng của Xóm (ảnh đại diện theo `photoKey`, huy hiệu vai trò, chip phòng, ví Xu...) ở `apps/web`, dựng từ các nguyên tố này.

## Thêm một component

1. Đọc mục tương ứng trong `spec/10-ui.md` §6 và chép các giá trị cụ thể (cỡ, bo góc, trạng thái, `aria-*`) thành yêu cầu. Chưa làm được thì dừng và hỏi chủ dự án, không thay bằng thứ "đơn giản hơn".
2. Tạo `src/<tên>/` với `<tên>.tsx`, `<tên>.css` nếu cần, `index.ts`, `README.md` theo mẫu các component đang có (đủ các mục `Purpose`, `Props`, `States`, `Accessibility`, `Tokens`, `Testing`).
3. Class CSS bắt đầu bằng `xom-`; biến cục bộ của component không bắt đầu bằng `--xom-` (ví dụ `--button-height`); màu, cỡ, khoảng cách, bo góc, bóng, thời lượng đều lấy từ token ngữ nghĩa. Không mã màu thô, không bảng màu thô, không tự đổi theme.
4. Thêm dòng `export * from "./<tên>/index.ts";` vào `src/index.ts`.
5. Thêm `test/<tên>/<tên>.test.tsx` cho hành vi suy từ spec, và thêm cặp màu mới vào `tokens/contrast.test.ts` nếu dùng màu chưa được kiểm tra.
6. Thêm mục trình diễn đủ trạng thái vào trang `/design` (`apps/web/src/app/design/_components/`).
7. Chạy `bun run check`. Các luật trong `test/rules/` báo ngay thiếu README hay `index.ts`, mã màu thô, hoặc biến `--xom-*` không tồn tại.

Quy ước code: không comment trong code, giải thích nằm ở README của component; tên định danh và tên file bằng tiếng Anh, kebab-case cho file, PascalCase cho component; import trong package dùng `#src/...` kèm đuôi file.

## Nguồn sự thật

| File | Là gì | Sửa tay? |
|---|---|---|
| `tokens/tokens.json` | **Nguồn sự thật**: bảng màu, màu ngữ nghĩa sáng/tối, chữ, khoảng cách, bo góc, đổ bóng, z-index, breakpoint, chuyển động, kích thước HUD | Có |
| `tokens/tokens.css` | CSS variables `--xom-*`, sinh từ JSON | **Không**, chạy `bun run tokens` |
| `tokens/contrast.test.ts` | Kiểm tra tương phản WCAG AA cho các cặp chữ/nền, kể cả chữ trên HUD đè lên bản đồ | Thêm cặp khi thêm token màu |

## Token được sinh thế nào

Script không ghi comment vào `tokens.css`; các quy ước của file sinh ra ghi ở đây:

- File sinh từ `tokens/tokens.json` bằng `bun run tokens`, không sửa tay.
- Chủ đề mặc định theo hệ thống; ép bằng `<html data-theme="light|dark">`.
- Khi giảm chuyển động, mọi thời lượng về gần 0 và thay đổi trạng thái vẫn tức thì.
- Khi giảm trong suốt, HUD gần như đặc để chữ luôn đọc rõ trên bản đồ.

`tokens.json` -> `scripts/build-tokens.ts` -> `tokens/tokens.css` (rồi Biome format) -> `scripts/build-preview.ts` nhúng CSS vào `design/ui-preview.src.html` để ra `design/ui-preview.html`. Chỉ sửa `tokens.json`, rồi chạy:

```sh
cd packages/ui
bun run tokens   # sinh lại tokens.css (đã format bằng Biome) và design/ui-preview.html
bun run preview  # chỉ ghép lại design/ui-preview.html từ design/ui-preview.src.html
bun test         # tương phản, luật của package, test component
```

Trang `/design` đọc thẳng `tokens.json` (không chép lại giá trị), nên token mới hiện ra ở đó mà không cần sửa trang.

## Dùng trong web (Next.js)

```tsx
import { Button, Field } from "@xom/ui";

<Field label="Tên xóm" />
<Button variant="primary" type="submit">Tạo xóm</Button>
```

Mỗi component tự nạp file CSS của nó khi được import, nên không cần thêm gì vào `globals.css`. `@xom/ui` nằm trong `transpilePackages` của `apps/web`; tokens phải được nạp một lần (`@import "@xom/ui/tokens.css"` trong `globals.css`).

## Ánh xạ Tailwind v4 (đề xuất trong spec, chưa dùng)

```css
/* apps/web/app/globals.css */
@import "tailwindcss";
@import "@xom/ui/tokens.css";

@theme inline {
  --font-sans: var(--xom-font-sans);
  --font-mono: var(--xom-font-mono);
  --color-bg: var(--xom-color-bg);
  --color-surface: var(--xom-color-surface);
  --color-text: var(--xom-color-text);
  --color-muted: var(--xom-color-text-muted);
  --color-accent: var(--xom-color-accent);
  --color-border: var(--xom-color-border);
  --radius-md: var(--xom-radius-md);
  /* … ánh xạ thêm khi cần, giữ tên ngữ nghĩa, không ánh xạ bảng màu thô */
}
```

- Component chỉ dùng **token ngữ nghĩa** (`--xom-color-text-muted`), không dùng bảng màu thô (`--xom-palette-gray-600`). Bảng màu thô chỉ để định nghĩa token.
- Chủ đề: mặc định theo hệ thống. Cài đặt tài khoản sáng/tối đặt `data-theme="light|dark"` trên `<html>`. Giảm chuyển động: `data-motion="reduce"`. Giảm trong suốt: `data-transparency="reduce"`.
- Font: `next/font/google` với `Geist`, `Geist_Mono`, `Source_Serif_4`, **bắt buộc** `subsets: ["latin", "vietnamese"]`.

## Dùng trong game (Phaser)

Phaser không đọc CSS variable. `packages/world-view` import `@xom/ui/tokens.json` và lấy màu presence, màu vai trò, màu Xu, màu khoá phòng ở `color.light` / `color.dark` (đổi `#RRGGBB` sang số `0xRRGGBB`). Chữ vẽ trên canvas (tên nhân vật) dùng cùng `font.sans`.

## Luật giữ bằng máy

`bun test` trong `packages/ui` chạy thêm các luật ở `test/rules/`:

| Luật | Kiểm tra |
|---|---|
| `token-references` | Mọi `--xom-*` được dùng trong `packages/ui/src` và `apps/web/src` đều có trong `tokens.css` |
| `no-literal-colors` | CSS trong `packages/ui/src` không có mã màu hex, `rgb()`, `hsl()` hay tên màu, không đọc bảng màu thô `--xom-palette-*`, không tự chuyển theme |
| `component-folders` | Mỗi thư mục component có `README.md` đủ các mục mẫu, `index.ts`, tệp `<tên>.tsx`, và được xuất từ `src/index.ts` |

## Quy ước tên

`--xom-<nhóm>-<tên>`: `color`, `shadow`, `text` (cỡ, `-lh`, `-tracking`), `space`, `radius`, `z`, `duration`, `ease`, `size`, `blur`, `opacity`, `breakpoint`, `palette`. Dấu chấm trong khoá đổi thành `_` (`--xom-space-0_5`).
