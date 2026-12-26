# @xom/protocol

Purpose: the contract shared by web, api, world, collab and worker. It defines every realtime message (WebSocket, MessagePack), every EventBus event (Redis Streams, JSON), every REST DTO and endpoint declaration, and the shared enums and primitives they all use. Zod schemas here are the source of truth; `contracts/` is generated from them.

## Current realtime contract

The current realtime contract is `PROTOCOL_VERSION = 8` (`src/realtime/connection.ts`). Version 2 tagged moves with ticks: `avatar:move` carries the server `tick` it targets, and the client never sends coordinates. Version 3 changes `Look` to three layers, `body`, `outfit` and `hair`, with a colour `variant` on outfit and hair (spec/13-avatar.md §6). Version 4 adds avatar `elevation` to snapshots and both `avatars:delta` tuples. Version 5 changes table-tennis serve behavior and requires the expanded `TableTennisMatch` state (`ball.z`, `ball.spin`, `rally`, `lastShot`, `lastBounce` and `swingSeq`). Version 6 changes realtime chat image references to lists of up to five IDs. Version 7 makes `Recording.sizeBytes` nullable. Version 8 makes `title` and `hostId` of a live event nullable (`ActiveMeetup`). See spec/04-realtime.md §3 (tick, movement, delta), §9 (chat), §10a (table tennis) and §14 (versions).

## Layout

| Path | Role | README |
|---|---|---|
| `src/` | entry point, codec, shared primitives, contract registry | `src/README.md` |
| `src/realtime/` | WebSocket messages (client ↔ world) | `src/realtime/README.md` |
| `src/bus/` | EventBus events (Redis Streams) | `src/bus/README.md` |
| `src/rest/` | REST endpoint declarations and DTOs | `src/rest/README.md` |
| `src/world/` | collision data schema for map items | `src/world/README.md` |
| `scripts/` | generator for `contracts/` | `scripts/README.md` |
| `test/` | contract tests | `test/README.md` |
| `contracts/` (repo root, generated) | OpenAPI, AsyncAPI and JSON Schema output | do not edit by hand |

## Commands

- `bun run contracts` (repo root) or `bun run --filter @xom/protocol gen`: regenerate `contracts/`.
- `bun test` and `bun run typecheck` inside this package; `bun run check` at the repo root runs everything.

## Language of data strings

Some strings are data that the generator turns into `contracts/*`: `summary` and `audience` of every message and bus event, `summary`, `permission`, `notes` and `description` of REST endpoints, `named(...)` descriptions and the prose in `scripts/gen-contracts.ts`. Write them in English, like identifiers, thrown error messages and test names. Text that reaches end users stays Vietnamese: API error messages and UI text quoted inside a summary. `src/bus/index.ts` and `src/rest/spaces.ts` still hold Vietnamese strings and are translated separately. The sample values in `src/examples.ts` are example user data and are Vietnamese.

## Rules for changes

- A changed message or endpoint is a contract change: update the schema here, then run `bun run contracts` and commit the output with the change (never edit `contracts/` by hand).
- After any edit, `contracts/` must not change unless the schema data changed. The test `test/contracts.test.ts` fails when the files on disk differ from the generator output.
- Breaking changes to realtime bump `PROTOCOL_VERSION`; adding optional fields or new messages does not.

## Testing

`bun test` runs the suites in `test/`: contract consistency, message and event naming, example validity, codec round trips and REST endpoint rules. None of them needs a database or network access.
