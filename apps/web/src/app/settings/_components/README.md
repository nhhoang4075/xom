# settings/_components

Sections of the settings page. Each section writes through the optimistic save (spec/10-ui.md section 6.3).

## Files

| File | Responsibility |
| --- | --- |
| `settings-nav.tsx` | `SettingsNav` and `SettingsTab`: left column with the three tiers. |
| `profile-section.tsx` | `ProfileSection`: avatar (choose, crop, preview, upload), display name, handle and bio. |
| `appearance-section.tsx` | `AppearanceSection`: theme, language, timezone and reduced motion. |
| `display-section.tsx` | `DisplaySection`: chat bubbles and character names on the map. |
| `focus-section.tsx` | `FocusSection`: default focus rhythm, replies to check-in via push notification, microphone during break hours. |
| `privacy-section.tsx` | `PrivacySection`: who may send direct messages, who sees online status, and whether "focusing" is shown. |
| `space-section.tsx` | `SpaceSection`: the Xóm tab, per space mute of notifications and chat, and pinning (up to 5). |

## Notes

- Each section file has a `SaveSettingChange` helper that applies the change at once and sends a partial patch.
- Profile photo uploads go through `lib/photo.ts`.

## Testing

`apps/web/test/settings-space-section.test.tsx` covers the space section.
