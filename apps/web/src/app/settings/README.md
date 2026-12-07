# settings

Settings page `/settings` (S18, spec/10-ui.md section 6.3).

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `SettingsPage`: left navigation with three tiers and the active section. |
| `layout.tsx` | `SettingsLayout`: wraps the page in `OutsideFrame`. |
| `_components/` | One component per settings section; see its README. |

## Behaviour

- Account tier: profile, appearance, privacy, focus and display. Each change is saved optimistically (spec/10-ui.md section 6.3).
- Xóm tier and Device tier are shown as "Sắp có" (coming soon).
- The page holds the active section and the profile form state; the shared optimistic hook saves partial patches one after another, and `revision` comes from the last server copy.

## Testing

Covered by `apps/web/test/settings-space-section.test.tsx` and the helpers in `apps/web/test/`.
