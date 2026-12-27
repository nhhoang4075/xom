# User tests

Purpose: suites for `src/users/`. The rules are in `src/users/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `profile.test.ts` | Postgres, suffix `users_profile` | Profile reads and writes, handle rules, profile photo keys: other extensions (png, gif) refused, another user's key refused, object size and type checked. |
| `shared-spaces.test.ts` | Postgres, suffix `profile_shared_spaces` | Shared-space order by viewer membership join time, non-shared space exclusion, empty results for self, anonymous viewers, and viewers with no shared space, and removed or banned membership exclusion. |
| `look.test.ts` | Postgres, suffix `users_look` | The look of a user: default of `{}` by hash of `userId`, a stored valid look, an old shape falling back per layer, a wrong part replaced, `checkUserLook` against `user_items`, `updateMyLook` (free and owned items saved and published; unowned paid and unknown items rejected with nothing written or published). |
| `my-items.test.ts` | Postgres, suffix `users_my_items` | `listMyItems`: an empty list for a user with no items, only the caller's items, newest first, with a retired style still listed. |
| `focus-board.test.ts` | Postgres, suffix `users_focus_board` | `getMyFocusStats`: days of zero, a session across midnight split by the user's days, the week from Monday, breaks and open sessions not counted, a time zone change, other people's sessions left out. `listMyFocusSessions`: order, signed cursor, open session. |
| `settings.test.ts` | none | `DEFAULT_USER_SETTINGS` covers every notification kind of the `spec/02` §6.4 matrix. A stored `timeZone` is matched without regard to letter case, aliases become canonical names, and anything else falls back to `Asia/Ho_Chi_Minh`. |

## Testing

`bun test packages/services/test/users`, or `bun run check`.
