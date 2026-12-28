# hooks

React hooks shared by several routes.

## Files

| File | Responsibility |
| --- | --- |
| `use-debounced-value.ts` | `useDebouncedValue`: the value after it has stopped changing for the given delay. |
| `use-optimistic-patch.ts` | `useOptimisticPatch`: optimistic save on top of `useQuery` and `useMutation` with a `scope`, so saves run one after another (spec/10-ui.md section 6.3). |
| `use-optimistic-action.ts` | `useOptimisticAction`: scoped optimistic actions with rollback and the shared retry toast. |
| `use-notification-read.ts` | `useNotificationRead`: marks one or all notifications as read with an optimistic cache update. |
| `use-dm-send.ts` | `useDmSend`: optimistic DM sends serialized per thread; waits for `message:acked` or retains `message:rejected` entries for retry. |
| `use-dm-threads.ts` | Loads DM threads and history from REST. Retrying repeats the failed page with the same cursor. Only the active view accepts responses. Message pages merge into `DmThreadStore`. |
| `use-account-settings.ts` | `useAccountSettings`: the account `UserSettings` with a partial optimistic save (toast "Đã lưu") and a load error text. |
| `use-world-view-source.ts` | `useWorldViewSource`: the stable `WorldViewSource` of a `WorldModel`; its `display()` returns the newest account display settings. |
| `use-web-push.ts` | `useWebPush`: browser support/status detection, user-initiated subscription and server-backed unsubscribe. |
| `use-stored-state.ts` | `useStoredState(key, schema, fallback, area)`: state kept on this machine (spec/10-ui.md section 6.4). The first render gives the fallback, storage is read afterwards. |
| `use-media-query.ts` | `useMediaQuery`, `usePhone` (`max-width: 767px`); false on the server. |
| `use-table-tennis-controls.ts` | `useTableTennisControls`: table tennis paddle input. Left/Right or A/D move the paddle; Space, Up or W swing with spin from the held direction; on touch, a quick upward flick (24 px within 180 ms, spin from the sideways distance / 80) swings and a tap can serve. Returns the local aim used for the target ghost. |
| `use-reduced-motion.ts` | `useReducedMotion()`: the account choice on `html[data-motion]`, else the system setting. |
| `use-device-settings.ts` | `useDeviceSettings`: the stored `DeviceSettings` and a patch function. |
| `use-camera-background.ts` | `useCameraBackground(stream, settings)`: the own preview with the background applied; the untouched stream while it loads or when it is off. |
| `use-camera-background-stop.ts` | `useCameraBackgroundStop`: why the background turned itself off. `useCameraBackgroundNotice`: a toast when that happens. |
| `use-media-devices.ts` | `useMediaDevices`: cameras, microphones and speakers, refreshed on `devicechange`. |
| `use-device-stream.ts`, `use-mic-level.ts` | Preview stream of one device with its problem (`prompt`, `blocked`, `missing`, `busy`) and the 0 to 8 microphone level. |
| `use-handle-status.ts` | `useHandleStatus`: whether a typed handle is free, checked with `GET /users/:handle` 300 ms after the last key. |
| `use-wearable-shop.ts` | `useMyCoins` (personal Xu from `GET /me/wallets`), `useOwnedWearables` (owned item keys from `GET /me/items`), `useBuyWearable` (`POST /me/purchases` with the caller's `Idempotency-Key`; adds the bought item to the cache, then refreshes wallets and items). |
| `use-fund.ts` | `useFundBalance`: the xóm fund balance from `GET /spaces/:spaceId/fund`. |
| `use-collision-debug.ts` | `useCollisionDebug`: toggle for the collision debug overlay. |
| `use-minutes-note.ts` | `useMinutesNote`: the minutes note of an event being viewed; asks the server again when the event starts, so the note appears without a reload (F-COL-03). |
| `use-collab-session.ts` | `useCollabSession`: opens and releases the shared connection of one whiteboard page or note, with its status and the other people in it. |

## Notes

- `useOptimisticPatch` shows the server copy plus the pending changes. A failed save drops only its own change and shows an error toast with a retry button. On a 409 conflict it reloads the server copy and retries once. Success toast is shown only when a success text is passed.
- The collision overlay is available only outside production and is turned on with the URL query `?debug=collision`.

## Testing

Pure parts are tested through `apps/web/test/optimistic-patch.test.ts`.
