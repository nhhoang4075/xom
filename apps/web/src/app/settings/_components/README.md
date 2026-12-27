# settings/_components

Parts of the settings screens (S18). Account sections save through the optimistic save (spec/10-ui.md section 6.3); device sections save in the browser.

## Files

| File | Responsibility |
| --- | --- |
| `settings-shell.tsx` | `SettingsShell`: title "Cài đặt", the nav and the content column; waits for the signed-in user. |
| `settings-nav.tsx` | `SettingsNav`: links grouped by the eyebrows "TÀI KHOẢN", "XÓM" and "THIẾT BỊ NÀY"; a horizontal scroll strip on a phone. |
| `settings-panel.tsx` | `SettingsPanel`: card with the page title and the scope label (account, xóm or device). |
| `account-settings-panel.tsx` | `AccountSettingsPanel`: loads `UserSettings` and hands them and the partial save to its children; shows the load error or a skeleton. |
| `setting-row.tsx` | `SettingRow`: one row with title, hint and a control (`switch`, `select`, `segmented` or `action`); select and segmented rows stack on a phone. |
| `account-section.tsx` | `AccountSection`: profile, email, data download and account deletion (the last two "Sắp có"). |
| `avatar-editor.tsx` | `AvatarEditor`: choose, crop, preview, upload and remove the profile photo. |
| `profile-form.tsx` | `ProfileForm`: display name, handle, bio, affiliation and newline-separated skills, saved with a button; shows the handle change window and next eligible date. |
| `appearance-section.tsx` | `AppearanceSection`: theme, language, time zone and reduced motion. |
| `notifications-section.tsx` | `NotificationsSection`: the kind x channel table of switches, including browser Web Push setup. |
| `privacy-section.tsx` | `PrivacySection`: who may send direct messages, who sees online status, "đang tập trung" and recaps ("Sắp có"). |
| `focus-section.tsx` | `FocusSection`: default rhythm, replies by push and joining a shared rhythm (`focus.autoJoinZoneRhythm`). |
| `focus-board.tsx` | `FocusBoard`: the user's own focus time by day or week from `GET /me/focus-stats` (F-FOC-05); no ranking and no other people. |
| `display-section.tsx` | `DisplaySection`: chat bubbles and character names on the map. |
| `space-section.tsx` | `SpaceSection`: every xóm of the user with mute, mute chat and pin switches (the Xóm của tôi page). |
| `device-section.tsx` | `DeviceSection`: camera, micro, speaker, receive quality and the local skip-prejoin choice, kept in the browser with no toast. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

`apps/web/test/settings-appearance-optimistic.test.tsx` covers the appearance section and `apps/web/test/settings-space-section.test.tsx` the space section.
