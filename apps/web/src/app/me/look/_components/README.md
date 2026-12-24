# me/look/_components

The Diện mạo screen (S19, F-WLD-17).

## Files

| File | Responsibility |
| --- | --- |
| `look-header.tsx`, `look-header.module.css` | `LookHeader`: the title "Diện mạo" and the balance chip. |
| `coin-balance.tsx`, `coin-balance.module.css` | `CoinBalance`: personal Xu, e.g. "1.240 Xu"; hidden until loaded. |

## Behaviour

- The preview and the panel share one fixed height; the page itself does not scroll on a desktop.
- Saving waits for the server (`spec/10-ui.md` section 6.3): the button reads "Đang lưu…" and the signed-in user changes only on success.
- A missing avatar sheet leaves that figure empty.
- Tabs follow S19 in `spec/11-screens.md`: Diện mạo has every layer with free and owned styles; Bộ sưu tập and Cửa hàng have Tóc and Trang phục only. Picking a shop style tries it on in any colour.
- While the preview wears a style the user does not own, the buy action takes the place of "Lưu diện mạo". Buying waits for the server (`spec/10-ui.md` section 6.3); on success the style stays on the preview and saving is allowed.
- Until `GET /me/items` answers, no style is treated as missing, so a saved look is never blocked by a slow request.

## Testing

The choices are tested in `apps/web/test/look-options.test.ts` and `apps/web/test/wearable-shop-options.test.ts`.

The shared editor and shop components are in `src/components/wearable-shop`.
