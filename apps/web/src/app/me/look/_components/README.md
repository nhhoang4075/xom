# me/look/_components

The Diện mạo screen (S19, F-WLD-17).

## Files

| File | Responsibility |
| --- | --- |
| `look-header.tsx`, `look-header.module.css` | `LookHeader`: the title "Diện mạo" and the balance chip. |
| `coin-balance.tsx`, `coin-balance.module.css` | `CoinBalance`: personal Xu, e.g. "1.240 Xu"; hidden until loaded. |
| `look-editor.tsx`, `look-editor.module.css` | `LookEditor`: draft look, tabs Diện mạo, Bộ sưu tập and Cửa hàng, "Hoàn tác", "Lưu diện mạo" and the buy action. |
| `buy-action.tsx` | `BuyAction`: "Mua {giá} Xu" or disabled "Thiếu {n} Xu", and the confirmation "Bạn đồng ý bỏ ra {giá} Xu để mua món đồ này?" / "Còn {n} Xu. Không hoàn lại." with one `Idempotency-Key` per confirmation. |
| `look-preview.tsx`, `look-preview.module.css` | `LookPreview`: the large animated figure in a stage that fills the card, 4 directions and "Ngẫu nhiên" at the bottom. |
| `layer-picker.tsx`, `layer-picker.module.css` | `LayerPicker`: the layers and styles a tab passes in, the colour dots of the worn style stay above the grid; only the grid scrolls. Optional "Không tóc", prices and an empty state. |
| `look-option.tsx`, `look-option.module.css` | `LookOption`: one choice (with its price in the shop), shown as the figure wearing it, cut to the head for skin and hair, the whole figure for an outfit. Each outfit keeps its own colour (the first one until the user picks another); hair styles all follow the chosen hair colour. |
| `colour-swatches.tsx`, `colour-swatches.module.css` | `ColourSwatches`: the colours of the chosen style as round dots, read from its sheets; two halves for an outfit. With no colour to pick (bald head) the row stays and shows one struck-through circle; skin has no colour row. |

## Behaviour

- The preview and the panel share one fixed height; the page itself does not scroll on a desktop.
- Saving waits for the server (`spec/10-ui.md` section 6.3): the button reads "Đang lưu…" and the signed-in user changes only on success.
- A missing avatar sheet leaves that figure empty.
- Tabs follow S19 in `spec/11-screens.md`: Diện mạo has every layer with free and owned styles; Bộ sưu tập and Cửa hàng have Tóc and Trang phục only. Picking a shop style tries it on in any colour.
- While the preview wears a style the user does not own, the buy action takes the place of "Lưu diện mạo". Buying waits for the server (`spec/10-ui.md` section 6.3); on success the style stays on the preview and saving is allowed.
- Until `GET /me/items` answers, no style is treated as missing, so a saved look is never blocked by a slow request.

## Testing

The choices are tested in `apps/web/test/look-options.test.ts` and `apps/web/test/wearable-shop-options.test.ts`.
