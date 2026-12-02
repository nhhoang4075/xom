# src

Purpose: the package entry point and the parts shared by all contracts: the MessagePack codec, the zod primitives, the contract registry, the shared enums and the example data used by tests and by the generated AsyncAPI.

## Files

| File | Responsibility |
|---|---|
| `index.ts` | re-exports the public surface of `realtime/`, `bus/`, `rest/`, `world/` and the root files |
| `codec.ts` | MessagePack encode and decode for realtime frames, with validation |
| `primitives.ts` | reusable zod types (ids, times, coordinates, handles, error body, pagination, look and look part, presence) |
| `registry.ts` | `named()` and `contractRegistry`: the only place that registers public schema names |
| `patch.ts` | `deepMerge` for partial updates (PATCH bodies and settings) |
| `enums.ts` | shared value lists (`DIRS`, `ROLES`, `ERROR_CODES`, ...) and `TILE_PX` |
| `examples.ts` | one valid example per realtime message and per bus event |
| `realtime/`, `bus/`, `rest/`, `world/` | see their own READMEs |

## codec.ts

- Realtime frames are binary MessagePack. Text frames are rejected by `apps/world/src/server.ts`, not by this file.
- `decodeClientMessage` enforces `MAX_CLIENT_FRAME_BYTES` (4 KB) before decoding; `decodeServerMessage` has no size limit.
- A failed decode returns `reason`: `too_large`, `not_msgpack` or `invalid`. `invalid` also returns `type` when the raw value has one and the zod `issues`; world uses `type` to answer `message:rejected`.
- Encoding validates by default. `validate: false` is only for the hot path `avatars:delta` sent every tick by world.

## primitives.ts

- `Id` is a UUIDv7 string. Reference fields are named `<entity>Id`.
- Time: `IsoDateTime` in REST (ISO 8601 UTC), `EpochMs` in realtime and bus (server clock). "Day" rules use `Asia/Ho_Chi_Minh` (`IsoDate`).
- Coordinates: `Px` (world pixels) and `Tile` (`tx`, `ty`); one tile equals `TILE_PX` (32) pixels.
- `StaticKey` (snake_case, stable forever), `MapKey` (kebab-case, Tiled object key), `Slug`, `Handle`, `DisplayName`, `ChatText` (1 to 2000 characters, trimmed) and `ReactionEmoji` (at most 16 bytes) are the length and format rules in one place.
- `ErrorBody` is the shape of every REST error: `{ error: { code, message, details?, requestId?, retryAfterMs? } }`. `message` is Vietnamese text for the user; `details` is machine-readable.
- `page()` builds `{ items, nextCursor }`; `nextCursor: null` means the end. `CursorQuery` takes `limit` from 1 to 100, default 20.

## registry.ts

`contractRegistry` is a private zod registry, not `z.globalRegistry`, so `contracts/` only holds Xóm schemas. `named(id, schema, description)` registers a schema and returns it unchanged; `id` becomes the OpenAPI component name and the JSON Schema file name. The generator in `scripts/` reads this registry.

## enums.ts (current comments carried here)

- Each list is the single source for a zod enum and a Postgres enum; the names follow spec/00-glossary.md. Adding or renaming a value means changing the glossary in the same PR first.
- `ERROR_CODES` is shared by REST (`error.code`) and realtime (`message:rejected.code`). Its comment block says a new code must also be added to the glossary.
- `CLOSE_REASONS` lists why world closes a connection (spec/04 §2). `FOCUS_END_REASONS` is the reason set for `focus:ended`.

## patch.ts

`deepMerge(base, patch)` skips `undefined` values, merges nested objects recursively, and replaces arrays, `null` and primitives. It is used for partial updates, so an omitted field keeps its value and `null` clears it.

## examples.ts

Valid examples used by tests and written into the AsyncAPI output. Adding a message or bus event without an example fails the tests. Example ids are fixed UUIDv7 values so generated contracts stay identical across runs. Example text (names, chat lines) is sample data, not product text.

## Testing

Covered by `test/` (see `test/README.md`). A change in this folder usually needs `bun run contracts` as well.
