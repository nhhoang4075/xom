# settings

Settings screens `/settings/*` (S18, spec/11-screens.md, spec/10-ui.md section 6.3).

## Files

| File | Responsibility |
| --- | --- |
| `layout.tsx` | `SettingsLayout`: `OutsideFrame` around the settings shell. |
| `page.tsx` | `/settings`: the Tài khoản page. |
| `appearance/`, `notifications/`, `privacy/`, `focus/`, `display/` | Account pages (scope "Áp dụng trên mọi thiết bị"). |
| `spaces/` | Xóm của tôi page (scope "Chỉ trong xóm này"). |
| `devices/` | Thiết bị page (scope "Chỉ trên thiết bị này"). |
| `_components/` | Shell, nav, panel, row and one component per section; see its README. |

## Behaviour

- Account pages save each change at once and show the toast "Đã lưu"; the profile form has a save button because the server can refuse a handle.
- The Tập trung page also shows the user's own focus time by day or week under its settings (F-FOC-05).
- The device page saves in the browser (`useDeviceSettings`) and shows no toast.
- Parts with no backend yet are disabled with the "Sắp có" tooltip.
- On a phone the left navigation becomes a horizontal scroll strip.

## Testing

Covered by `apps/web/test/settings-appearance-optimistic.test.tsx`, `apps/web/test/settings-focus-board.test.tsx` and `apps/web/test/settings-space-section.test.tsx`.
