# me/look/_components

The Diện mạo screen (S19, F-WLD-17).

## Files

| File | Responsibility |
| --- | --- |
| `look-editor.tsx`, `look-editor.module.css` | `LookEditor`: draft look, tabs, "Hoàn tác" and "Lưu diện mạo". |
| `look-preview.tsx`, `look-preview.module.css` | `LookPreview`: the large animated figure in a stage that fills the card, 4 directions and "Ngẫu nhiên" at the bottom. |
| `layer-picker.tsx`, `layer-picker.module.css` | `LayerPicker`: skin, hair or outfit, the colour dots of the chosen style stay above the grid; only the grid scrolls. |
| `look-option.tsx`, `look-option.module.css` | `LookOption`: one choice, shown as the figure wearing it, cut to the head for skin and hair, the whole figure for an outfit. Each outfit keeps its own colour (the first one until the user picks another); hair styles all follow the chosen hair colour. |
| `colour-swatches.tsx`, `colour-swatches.module.css` | `ColourSwatches`: the colours of the chosen style as round dots, read from its sheets; two halves for an outfit. With no colour to pick (bald head) the row stays and shows one struck-through circle; skin has no colour row. |
| `look-figure.tsx` | `LookFigure`: one frame (or the idle loop) of a composed look on a canvas, through `@xom/world-view/look`. |

## Behaviour

- The preview and the panel share one fixed height; the page itself does not scroll on a desktop.
- Saving waits for the server (`spec/10-ui.md` section 6.3): the button reads "Đang lưu…" and the signed-in user changes only on success.
- A missing avatar sheet leaves that figure empty.
- "Bộ sưu tập" and "Cửa hàng" are "Sắp có" (economy paused).

## Testing

The choices are tested in `apps/web/test/look-options.test.ts`.
