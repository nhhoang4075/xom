# Xóm spec

The spec is the source of truth for product behavior and technical contracts. The repository contains the Next.js web app, API, realtime world, collaboration service, and worker; `01-product.md` marks each feature code Built or Planned.

## Map

| File | What it defines |
|---|---|
| [00-glossary.md](00-glossary.md) | Canonical names for code, contracts, and UI |
| [01-product.md](01-product.md) | Product scope and implementation status by feature code |
| [02-domain.md](02-domain.md) | Domain rules, permissions, economy, activity, and state transitions |
| [03-architecture.md](03-architecture.md) | Services, ports, and system boundaries |
| [04-realtime.md](04-realtime.md) | WebSocket messages and realtime behavior |
| [05-api.md](05-api.md) | REST endpoints |
| [06-data.md](06-data.md) | Tables, storage, and retention |
| [10-ui.md](10-ui.md) · [11-screens.md](11-screens.md) | UI behavior and screen flows |
| [12-world.md](12-world.md) · [13-avatar.md](13-avatar.md) | Map, world rendering, and avatar appearance |

Machine-readable contracts live in `packages/protocol` (zod schemas and endpoint maps), `packages/db` (database schema), and `packages/core/src/ports` (ports). Generated OpenAPI, AsyncAPI, and JSON Schema files live in `contracts/`; do not edit them by hand.

## How to change a contract

1. Add or rename its canonical term in `00-glossary.md`.
2. Change the source schema or port and the matching spec in the same change.
3. Run `bun run contracts` and include the generated `contracts/*` files.
4. For a breaking change, update `PROTOCOL_VERSION` as required by `04-realtime.md` and record the design decision in `_decisions.md`.
