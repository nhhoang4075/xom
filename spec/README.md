# Xóm spec

This spec set is the **unified design** of Xóm. Any member or coding agent who joins reads here first, before writing code.
The HTML documents in `docs/` are explanatory and learning material (reasons, comparisons, demos); they are kept locally and are not in git (the last tracked copy is in git history). When `docs/` and `spec/` conflict, **`spec/` is right**.

## Reading order

| File | Content | Who needs to read it |
|---|---|---|
| [00-glossary.md](00-glossary.md) | Standard names of every entity, message, table; naming rules | Everyone, required |
| [01-product.md](01-product.md) | Vision, users, feature catalogue with `F-…` codes, priorities, acceptance criteria | Everyone |
| [02-domain.md](02-domain.md) | Business rules: permissions, the Xu economy, limits, state lifecycles | Backend, world-view, QA |
| [03-architecture.md](03-architecture.md) | Services, ports/adapters, who owns which data, main flows | All devs |
| [04-realtime.md](04-realtime.md) | WebSocket protocol: messages, tick, snapshot/delta, errors | world, web, world-view |
| [05-api.md](05-api.md) | REST conventions, authentication, errors, pagination, endpoint list | API, web |
| [06-data.md](06-data.md) | Postgres, Redis, R2 schemas; migration rules | Backend |
| [10-ui.md](10-ui.md) | Design system: tokens, type, colour, components, motion | Web, designer |
| [11-screens.md](11-screens.md) | Screen list, layouts, user flows | Web, designer, QA |
| [12-world.md](12-world.md) | World style, tiles, point of view, Tiled conventions, xóm templates | Game, map artists |
| [13-avatar.md](13-avatar.md) | Layered characters: spritesheet, animation, appearance catalogue | Game, artists |
| [`design/ui-preview.html`](../design/ui-preview.html), [`design/world-preview.html`](../design/world-preview.html) | Preview pages (open directly in the browser): the UI and the world, assembled from the real tokens | Everyone |

## Machine-readable contracts

The most important contract is **code that runs**, not prose:

| Where | What it is | Source of truth for |
|---|---|---|
| `packages/protocol` | Zod schemas of every realtime message and REST DTO | Every TypeScript app |
| `contracts/asyncapi.yaml`, `contracts/openapi.yaml`, `contracts/schemas/*.json` | Generated automatically from `packages/protocol` (`bun run contracts`) | Services written in other languages (Go, Python…) |
| `packages/db` | Drizzle schema + SQL migrations | Postgres |
| `packages/core/src/ports` | Interfaces of the ports | Adapters |
| `packages/ui/tokens` | Design tokens (CSS variables + JSON) | Web, world-view |

Do not edit files in `contracts/` by hand; edit the zod schemas, then run the generator again.

## How to change a contract

1. Renaming or adding a concept: edit `00-glossary.md` first.
2. Edit the schema (`packages/protocol` or `packages/db`) and the matching spec **in the same PR**.
3. Run `bun run check` and `bun run contracts`, and commit the generated files too.
4. Breaking changes (removing a field, changing a type): bump `PROTOCOL_VERSION` and record it in the "Change history" section of the related spec.

## Status

Spec v0.1 (17/10/2026). There is no application code yet; the repo only has the spec, the contracts and the workspace skeleton.
