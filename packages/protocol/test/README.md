# test

Purpose: the checks that keep the contract consistent with itself and with `contracts/`. Run with `bun test` in `packages/protocol`. No database, no network, no running server.

## Files

| File | What it checks |
|---|---|
| `contracts.test.ts` | `contracts/` on disk equals the generator output; `x-xom-*` fields hold only machine values |
| `chat-image.test.ts` | `chat:send` accepts zero, one or five matching image IDs, rejects six, duplicate IDs, mixed lists and images for the wrong channel. |
| `realtime.test.ts` | message naming (`entity:verb`, imperative for client to server, past tense or state noun for server to client), unions cover every message, one valid example per message, invalid examples rejected, MessagePack round trips, the `avatars:delta` size budget, and that a wrong message returns its `type` so world can answer `message:rejected` |
| `bus.test.ts` | bus event naming and uniqueness, the union covers every definition, one example per event, Redis Stream field round trip |
| `rest.test.ts` | endpoint naming and uniqueness, version and deprecation rules, `endpointPath`, parameter schemas, idempotency on purchases, partial PATCH bodies, `UpdateMeRequest` affiliation and skill limits, `CreateFileRequest` folder rules and the size and type checks left to the service, `listSpaceFiles` `q` and `deleted`, `restoreFile` method and path, `UpdateWhiteboardLibraryRequest` limits (200 items, `baseVersion` integer of at least 0, item id and name lengths), `CreateBoardPageRequest` and `RenameBoardPageRequest` names (1 to 60 characters after trimming), `ShowBoardPageRequest`, the six whiteboard-page endpoints and their paths, `Profile.sharedSpaces` nullable visit time, device settings defaults, purchase result variants |
| `space-settings.test.ts` | `JoinPolicy` independent of visibility, partial `UpdateSpaceRequest` without defaults, `TimeZone` accepting names of the fixed list and turning aliases into canonical names in space and user settings requests, `matchTimeZone` ignoring letter case, legacy `Space` responses without `joinPolicy` or `timezone`, the list itself (no duplicates, `Asia/Ho_Chi_Minh` and `UTC` present, `Asia/Saigon` absent) and the alias table |
| `world/` | collision schema rules (see `world/README.md`) |

## Conventions

- Test names are English. Test data (for example a Vietnamese error message used as an input) may stay in Vietnamese when it is product text.
- Expected values come from spec/04 and spec/05 (the limits, names and enum values), not copied from the implementation; when a test fails because the spec and code disagree, fix the code.
- The word lists in `realtime.test.ts` (`IMPERATIVE`, `NOUNS`) are the allowed verbs and state nouns for message names. Adding a message with a new word means adding the word here in the same change.

## Commands

- `bun test` runs everything. `bun run typecheck` checks types. `bun run check` at the repo root runs the whole repo.
- After changing a schema, run `bun run contracts` before the test run; the contract test fails while `contracts/` is stale.
