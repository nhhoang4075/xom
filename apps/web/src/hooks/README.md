# hooks

React hooks shared by several routes.

## Files

| File | Responsibility |
| --- | --- |
| `use-optimistic-patch.ts` | `useOptimisticPatch`: optimistic save on top of `useQuery` and `useMutation` with a `scope`, so saves run one after another (spec/10-ui.md section 6.3). |
| `use-stored-state.ts` | `useStoredState(key, schema, fallback, area)`: state kept on this machine (spec/10-ui.md section 6.4). The first render gives the fallback, storage is read afterwards. |
| `use-collision-debug.ts` | `useCollisionDebug`: toggle for the collision debug overlay. |

## Notes

- `useOptimisticPatch` shows the server copy plus the pending changes. A failed save drops only its own change and shows an error toast with a retry button. On a 409 conflict it reloads the server copy and retries once. Success toast is shown only when a success text is passed.
- The collision overlay is available only outside production and is turned on with the URL query `?debug=collision`.

## Testing

Pure parts are tested through `apps/web/test/optimistic-patch.test.ts`.
