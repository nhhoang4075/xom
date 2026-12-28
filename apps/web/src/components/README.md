# components

Shared UI components of the web app that are not tied to one route.

## Files

| File | Responsibility |
| --- | --- |
| `photo-grid.tsx` | `PhotoGrid`: layout of one to four photos (natural ratio, two squares, one wide over two, two by two). |
| `avatar.tsx` | `Avatar`: turns a `photoKey` into a URL and draws it with `ProfilePhoto` from `@xom/ui` (spec/10-ui.md section 6.1, profile photo). |
| `outside-frame.tsx` | `OutsideFrame`: common frame of pages outside a xóm (spec/11 section 1). |
| `follow-list-dialog.tsx` | `FollowListDialog` and `FollowListItem`: paginated list of followers, following or friends of a user; opened from a profile and from the "Bạn bè" row on `/home`. |
| `retry-notice.tsx` | `RetryNotice`: a centered load-error line with a small "Thử lại" button, for panels and tabs that fetch their own data. |
| `outside-bar.tsx` | `OutsideBar`: floating top bar with the logo and, when signed in, the account menu. Search is disabled until it exists. |
| `outside-bar.tsx` | `OutsideBar`: floating top bar with the logo and, when signed in, the account menu and the search box. |
| `quick-search.tsx` | `QuickSearch`: the top bar search box (Ctrl or Cmd K) for people and public xóm (F-SOC-07). |
| `centered-card.tsx` | `CenteredCard`: the sign-in (400 px) and invite (420 px) card. |
| `page.module.css` | Shared page width, type and layout classes of the outside screens. |
| `volume-controls.tsx` | `VolumeControls`: the call, radio and effects volume sliders, shared by the settings page and the device settings dialog; effects volume 0 turns the effect sounds off. |
| `xu-coin.tsx` | `XuCoin`: the pixel gold coin with an X that stands for Xu wherever an amount is shown. |
| `xp-icon.tsx` | `XpIcon`: the pixel blue spark that stands for experience (XP) next to an amount. |
| `pixel-sprite.tsx` | `PixelSprite`: draws a 12×12 pixel art grid as SVG, used by `XuCoin` and `XpIcon`. |
| `theme-menu.tsx` | `ThemeMenu`: light, dark or follow-system switch in the top bar; saves the account `theme` setting optimistically. |
| `soon.tsx` | `Soon`: "Sắp có" tooltip around a disabled control. |
| `office-tour.tsx` | Lazy preview of the team office using the World renderer and resident profiles. |
| `map-preview.tsx` | `MapPreview`: draws a template's real map as a plain rectangle (the walkable bounds, zones and unlocked areas only; no outlines, no furniture) from `templateMap`; nothing is invented. |
| `device-pickers.tsx` | `DevicePickers`: camera, micro and speaker selects, speaker test, background blur and background image (not on a phone), shared by the device check and the device settings dialog. |
| `camera-background-control.tsx`, `camera-background-control.module.css` | `BackgroundBlurControl` (switch, then "Nhẹ" or "Mạnh") and `BackgroundImageControl`. Choosing one clears the other. Both are disabled, with the reason, after the machine was too slow or the browser cannot do it (F-MED-04). |
| `send-quality-control.tsx` | `SendQualityControl`: the outgoing quality choice (Tự động, Tiết kiệm, Chuẩn, Cao) shared by the device dialog and `/settings`; "Cao" follows the `network` prop. |
| `notification-bell.tsx`, `notification-row.tsx` | `NotificationBell` and `NotificationRow`: unread count, recent notifications, and read/navigation actions. |
| `soon-menu-item.ts` | `soonMenuItem`: a disabled menu item that shows "Sắp có". |
| `form-message.tsx` | `FormError` and `Hint` text. |
| `join-request-action.tsx` | `JoinRequestAction`: asks to join an `approval` xóm, or shows the pending request with its age and "Huỷ yêu cầu"; waits for the server (F-ADM-03). |
| `join-request-action.module.css` | Its styles. |
| `report-dialog.tsx` | `ReportDialog`: asks for a reason and an optional note, then sends a report of a post, message or file; waits for the server (F-ADM-05). |
| `report-dialog.module.css` | Its styles. |
| `system-message.tsx` | `SystemMessage`: layout of the not-found and error screens (S20). |
| `*.module.css` | Styles of the component with the same name. |
| `space-pinned-badge.tsx` | `SpacePinnedBadge`: the "Đã ghim" badge next to a space name when the member pinned it (renders nothing when not pinned). |
| `look-figure.tsx` | `LookFigure`: one frame (or the idle loop) of a composed look on a canvas, through `@xom/world-view/look`. |

## Testing

No tests in this folder. The fallback letter, colours and presence marks are tested in `packages/ui/test/profile-photo/`.
| `comment-thread.tsx` | `CommentThread`: paged comments of a post or an event; a new comment shows at once and can be resent. |
