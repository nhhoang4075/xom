# lib

Plain TypeScript helpers of the web app (no React components). Subfolders group the REST client, the world socket and design-token helpers.

## Files

| File | Responsibility |
| --- | --- |
| `account-settings-channel.ts` | Tells the other open tabs of this browser that the account settings were saved, so they reload them. Carries no data. |
| `optimistic-patch.ts` | Pure part of the optimistic save: merges the server copy with pending changes, drops one change, and runs one save with 409 handling. |
| `google-login.ts` | `isGoogleLoginEnabled`: the login page disables the Google button when `NEXT_PUBLIC_GOOGLE_LOGIN` is `off`; any other value or none keeps it on. |
| `turnstile.ts` | Resolves the public Turnstile site key and the `humanCheckToken` sent to email sign-in, using `dev` when the key is empty. |
| `paths.ts` | `safeNext` blocks open redirects after sign-in. `inviteCodeFrom` reads an invite code from a plain code or a pasted link. |
| `go-to-route.ts` | `goToHref` builds and `readGoToRoute` reads the `/s/<spaceId>?goToMeetup=<meetupId>&startsAt=<ms>` link of an event reminder; `currentMeetupZone` picks the room from the event as it is now. |
| `photo.ts` | `photoUrl` builds the API photo-read URL. `cropAndCompressAvatar` crops to a 512 x 512 square, strips EXIF and exports WebP (JPEG fallback). `uploadAvatar` asks for an upload ticket and sends the bytes. |
| `stored-state.ts` | `createStoredState`: state kept in `localStorage` or `sessionStorage` (spec/10-ui.md section 6.4). The value is checked with a zod schema on read and falls back to the default when wrong; every read and write is in `try/catch`, and a blocked write keeps the value in memory only; other tabs are told through the `storage` event (local only). Stores on the same key in one tab notify each other. Used by `lib/media` and by `hooks/use-stored-state.ts`. |
| `time-zone-options.ts` | `timeZoneOptions`: select options of every name in `TIMEZONES` from `@xom/protocol`, the same list the server accepts, each labelled with its current GMT offset. Not `Intl.supportedValuesOf`, whose list depends on the browser and holds old names the server rejects. |
| `focus-board.ts` | Rows of the focus time board (7 days, or 8 weeks from Monday) from `FocusStats`, and `focusTotalText` for minutes as hours and minutes. |
| `report-labels.ts` | `REPORT_REASON_LABELS` and `REPORT_TARGET_LABELS`: Vietnamese names of report reasons and reported content (F-ADM-05). |
| `theme.ts` | Applies theme and reduced-motion settings to `<html>`, and reads and writes the `xom_theme` cookie. |
| `notifications/` | Maps notification kinds to display text, icons and targets; groups by date; updates notification query caches. |
| `economy/` | `wallet-cache.ts`: query keys of the personal wallets and the xóm fund, and `cacheWalletChanged`, which writes the balance from `wallet:changed` into those caches and refreshes them (and the ledgers). `fund-display.ts`: pure helpers for the "Quỹ xóm" and "Ví" panels (ledger labels, level progress, contribution input check). |
| `push/` | Pure Web Push support, state and VAPID key helpers. The payload contract is `WebPushPayload` from `@xom/protocol`. |

## Subfolders

| Folder | Content |
| --- | --- |
| `api/` | REST client, token store and endpoint wrappers. |
| `notifications/` | Notification presentation and cache helpers. |
| `world/` | World socket client, model and input helpers. |
| `media/` | Media session (rooms, proximity, microphone and camera). |
| `device/` | Browser device helpers for the device check and settings: `enumerate-devices.ts` (grouped device lists), `device-select.ts` (select options and ids of devices), `play-test-tone.ts` (speaker test), `preview-errors.ts` (turns a `getUserMedia` error into `prompt`, `blocked`, `missing` or `busy`). |
| `design/` | Token variable name helpers. |
| `onboarding.ts` | `onboardingPath` and `onboardingNext` carry the page to return to; `handleStatus` is the state of the username field. |
| `look/` | Choices of the Diện mạo screen over the wearable catalog. |

## Notes

- `safeNext` runs five checks: input shape and length, same-origin parsing by the browser, origin check after parsing, and a second pathname check after normalisation. Example of an attack it blocks: `/login?next=//evil.com`.
- The theme cookie lasts one year so the server can set `data-theme` before the first paint.
- The avatar output is never PNG (spec/05 and spec/06).

## Testing

`apps/web/test/` covers these helpers, for example `photo.test.ts`, `optimistic-patch.test.ts` and `access-token.test.ts`.
