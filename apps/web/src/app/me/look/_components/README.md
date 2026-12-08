# me/look/_components

The Diện mạo screen (S19, F-WLD-17).

## Files

| File | Responsibility |
| --- | --- |
| `look-editor.tsx`, `look-editor.module.css` | `LookEditor`: draft look, tabs, "Hoàn tác" and "Lưu diện mạo". |
| `look-preview.tsx`, `look-preview.module.css` | `LookPreview`: the large animated figure, 4 directions, "Ngẫu nhiên". |
| `layer-picker.tsx`, `layer-picker.module.css` | `LayerPicker`: skin, outfit or hair, then the colour of the chosen style. |
| `look-option.tsx`, `look-option.module.css` | `LookOption`: one choice, shown as the whole figure wearing it. |
| `look-figure.tsx` | `LookFigure`: one frame (or the idle loop) of a composed look on a canvas, through `@xom/world-view/look`. |

## Behaviour

- Saving waits for the server (`spec/10-ui.md` section 6.3): the button reads "Đang lưu…" and the signed-in user changes only on success.
- A missing avatar sheet leaves that figure empty.
- "Đồ của tôi" and "Cửa hàng đồ mặc" are "Sắp có" (economy paused).

## Testing

The choices are tested in `apps/web/test/look-options.test.ts`.
