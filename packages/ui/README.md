# @xom/ui

Design token của Xóm (và sau này: component React dùng chung). Quy tắc thiết kế đầy đủ ở [`spec/10-ui.md`](../../spec/10-ui.md); bản xem trước ở [`design/ui-preview.html`](../../design/ui-preview.html).

## Nguồn sự thật

| File | Là gì | Sửa tay? |
|---|---|---|
| `tokens/tokens.json` | **Nguồn sự thật**: bảng màu, màu ngữ nghĩa sáng/tối, chữ, khoảng cách, bo góc, đổ bóng, z-index, breakpoint, chuyển động, kích thước HUD | Có |
| `tokens/tokens.css` | CSS variables `--xom-*`, sinh từ JSON | **Không**, chạy `bun run tokens` |
| `tokens/contrast.test.ts` | Kiểm tra tương phản WCAG AA cho các cặp chữ/nền, kể cả chữ trên HUD đè lên bản đồ | Thêm cặp khi thêm token màu |

```sh
cd packages/ui
bun run tokens   # sinh lại tokens.css (đã format bằng Biome) và design/ui-preview.html
bun run preview  # chỉ ghép lại design/ui-preview.html từ design/ui-preview.src.html
bun test         # kiểm tra tương phản
```

## Dùng trong web (Next.js + Tailwind v4)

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

## Quy ước tên

`--xom-<nhóm>-<tên>`: `color`, `shadow`, `text` (cỡ, `-lh`, `-tracking`), `space`, `radius`, `z`, `duration`, `ease`, `size`, `blur`, `opacity`, `breakpoint`, `palette`. Dấu chấm trong khoá đổi thành `_` (`--xom-space-0_5`).
