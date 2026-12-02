# AGENTS.md: guide for people and coding agents working on Xóm

Xóm is a 2D virtual space in the browser where a group (class, club, team, group of friends) lives together: working, meeting, doing projects, having fun. Each group has its own **xóm** (space): walk as a character, walk up close to talk, share a whiteboard, share documents, and build the xóm together with Xu.

## Read before working

1. `spec/00-glossary.md`: **mandatory**. Use exactly the names there for code, tables, messages, UI text.
2. `spec/README.md`: the map of the specs. Read the spec of the part you are about to work on.
3. Machine-readable contracts: `packages/protocol` (messages and DTOs), `packages/db` (schema), `packages/core/src/ports` (ports).

## Rules that must not be broken

- **Do not invent new names.** If a name is missing, add it to the glossary in the same PR.
- **Contract first, code second.** A new message or endpoint must have a zod schema in `packages/protocol` before an app uses it. A new table must be in `packages/db`.
- **The server decides.** Positions, permissions, Xu, rewards are all computed by the server. The client only sends intent.
- **Pure core.** `packages/core` does not import SDKs, the DB, `bun`, `node:*` or frameworks. SDKs live only in `packages/adapters`. `packages/services` does not import `@nestjs/*`.
- **Saving on the web follows `spec/10-ui.md` §6.3.** Optimistic only for low-risk actions (settings, reactions, follow, chat) and using the shared helper; Xu, permissions, room lock, invites wait for the server.
- **Each table is written by only one service** (see `spec/03-architecture.md`).
- **Imports do not use `../`.** Within the same package: `#src/...` (declared in `imports` of `package.json`). To another package: `@xom/...`. Same directory: `./...`. Always write the file extension (`.ts`, `.tsx`).
- **Do not punish users.** Do not measure keyboard/mouse activity to score rewards; anti-cheating is done with limits and reward caps.

## The spec is the source of truth

Code that diverges from the spec is **a bug in the code**, even if the code runs and the tests are green. This has gone wrong here once (HMAC signing instead of EdDSA, a cookie used as the session instead of Bearer + refresh, a backoff different from the formula) and then the spec was edited to match the code; do not repeat it.

- **Do not edit the spec to match the code.** The spec changes only when the project owner decides to change the design; record the decision and reason in `spec/_decisions.md` in the same PR. When reporting a divergence, propose fixing the code, do not offer "fix the spec" as an equal option.
- **The spec is an initial design, it may have contradictions or weak spots.** If you see the spec should change for a legitimate reason (contradiction between files, design weakness, a clearly better way), **propose it to the project owner**: what the spec says, what to change it to, why, what is gained and lost. "The code already does it that way" is not a reason. Wait for approval before coding the proposal. Once approved, record it in `spec/_decisions.md` (who decided, date, original choice, reason) then edit the spec, with a history line if the file has one.
- **Before coding:** list the concrete requirements in the spec (numbers, formulas, algorithms, libraries, protocols, cookie attributes, error codes) and do exactly that. If something cannot be done yet, ask, do not substitute something "simpler". An agreed shortcut must have `TODO(spec/xx §y)` in the code and an issue.
- **"Minimal", "vertical slice"** means fewer features, not behaviour different from the spec.
- **Delegating to an agent:** quote the spec requirements verbatim in the brief (not just "read §2"); forbid diverging on its own, and where it has to diverge it reports back.
- **Acceptance:** check each spec requirement against the code. Tests written by the very person who wrote the code only prove the code agrees with itself; values in tests come from the spec.
- **Review:** compare with the original spec plus approved changes; look at `git log -p spec/` to find places where the spec was edited to match the code.

## Tools

- Bun for everything: `bun install`, `bun run`, `bun test`, `bunx`. **Do not use npm, pnpm, yarn.**
- Node 22 only to run Wrangler. Do not install other Node versions.
- Biome for lint and format. TypeScript strict.
- PostgreSQL 17. Tests touching the DB use a separate database, not the dev DB.

| Command | Job |
|---|---|
| `bun run check` | typecheck + lint + test |
| `bun run contracts` | regenerate `contracts/*` from `packages/protocol` |

## Repo structure

```
apps/web            Next.js: pages and UI
apps/api            NestJS on Bun: REST
apps/world          Bun.serve WebSocket: positions, chat, presence
apps/collab         Hocuspocus: Yjs for whiteboard and notes (not there yet)
apps/worker         Reads EventBus: rewards, calendar reminders, gatherings (only a consumer skeleton so far)
packages/core       Pure rules (no dependencies)
packages/protocol   Zod schemas: realtime messages + REST DTOs
packages/services   Use cases, taking ports as parameters
packages/db         Drizzle schema + migrations
packages/adapters   Every third-party SDK
packages/world-view Phaser 4: only draws state (not there yet)
packages/ui         React components + design tokens
contracts/          Generated: openapi, asyncapi, JSON Schema
spec/               The design (source of truth)
docs/               Explanatory and stack study documents (HTML)
```

## Where to put files

Source decision: `spec/_decisions.md` ("Code structure and naming"). If you do not know where to put something, ask, do not create a new place.

| Kind of code | Place |
|---|---|
| Pure business rules (numbers, formulas, permissions) | `packages/core/src/rules` |
| DTO types, messages, enums | `packages/protocol` (export types with the same name as the schema; response `z.output`, request `z.input`; places receiving an already checked request use `z.output<typeof X>`) |
| Use cases (read/write DB, call ports) | `packages/services/src/<domain>/`; take `Pick<Deps, …>` with exactly the part needed |
| Queries without rules | `packages/db/src/queries` |
| Port implementations with an SDK or a fake | `packages/adapters/src/<port>/<implementation>.ts` |
| REST routes | `apps/api/src/<feature>/` (controller + module); infrastructure in `apps/api/src/shared/`; ports wired with their own DI tokens (`apps/api/src/config/tokens.ts`) |
| World | calls `packages/services` for all DB access, does not import `drizzle-orm` |
| Web: pages | `apps/web/src/app/`; do not declare other components in a page file; a page's own components are in `_components/` |
| Web: has JSX, used on several pages | `apps/web/src/components/`; primitives that do not know about Xóm go in `packages/ui` |
| Web: Context + accompanying hooks | `apps/web/src/providers/` |
| Web: reusable hooks, no Context | `apps/web/src/hooks/` |
| Web: no React involved | `apps/web/src/lib/` (`lib/api/`, `lib/world/`, pure functions) |

- Shared directories are named `shared/`. A file name states its responsibility; do not use `common.ts`, `utils.ts`, `helpers.ts`, `http.ts`, `system.ts`, `runtime.ts`. One file, one responsibility.
- One name, one source: do not redefine types, enums, constants that already exist in another package; import them.
- File names in kebab-case; components in PascalCase. Tests are in `test/`, subdirectories matching `src/`.

## Language

**English everywhere**: code, comments if any are allowed (`//`, `/* */`, JSDoc, SQL `--`), READMEs and all markdown files, `spec/`, config descriptions, test names, commit messages, file names, identifiers (variables, functions, types, tables, columns) and error messages in code. Vietnamese, written with full diacritics, only for `docs/`, end-user UI strings (including UI copy quoted in `spec/`) and the HTML design files in `design/`.

The rule applies to all new code and all code you modify; no need to translate old code in bulk in an unrelated PR. Every brief given to a sub-agent must restate this rule.

## Commit

Follow [Conventional Commits](https://www.conventionalcommits.org): `<type>(<scope>): <description>`, English, concise, lowercase, no trailing period, first line ≤ 72 characters.

- `type`: `feat` · `fix` · `refactor` · `perf` · `test` · `docs` · `chore` · `build` · `ci` · `style`.
- `scope`: an app or package name (`core`, `protocol`, `db`, `ui`, `world-view`, `api`, `world`, `worker`, `collab`, `web`) or `spec`, `design`.
- Contract-breaking change: add `!` (`feat(protocol)!: ...`) and write `BREAKING CHANGE:` in the body.
- Do not add an AI `Co-Authored-By` line (Claude, Copilot…) to commits, and do not add a "Generated with…" line to PRs.
- Examples: `feat(db): add post audience column`, `fix(world): close stale zone visits on restart`, `docs(spec): add privacy rules for posts`.

## Branches and PRs

- `main` is always green and nobody pushes to it directly, agents included: every change goes through a PR.
- Branch names `<type>/<scope>-<short-description>`, lowercase, joined with hyphens, `type` and `scope` as in section Commit: `feat/world-tiled-maps`, `fix/api-magic-link-redirect`, `docs/spec-branch-rules`. Agent branches are named the same way.
- One PR does one thing. The PR title follows Conventional Commits (it becomes the commit on `main`). The PR body records the feature codes (`F-WLD-01`…) and how to check.
- Merge with **squash merge**. Update a branch with `git rebase origin/main`, do not merge `main` into the branch. If someone else already uses the branch, `git push --force-with-lease`, do not use `--force`.
- Generated files (`contracts/*`, `docs/code/symbols.html`) are not edited by hand, not even when resolving conflicts: after the rebase rerun `bun run contracts` or `bun run code-map` and commit the result.
- Migrations (`packages/db/drizzle`): only add new migrations, do not edit a migration already in `main`. When two PRs both add a migration, the PR merged later drops its own migration, rebases, then reruns `bun run --filter @xom/db generate` to get the next sequence number.
- `bun.lock` conflict: take the `main` version then run `bun install`.
- A PR is merged when CI (`bun run check`) is green and one person approves (the project owner, or the coordinator for an agent's PR).
- Do not keep working on a merged branch, open a new branch from `main`.

## Done means

- `bun run check` is green.
- Each related spec requirement has been checked against the code (not just looking at tests).
- Contract and spec updated in the same PR if behaviour changes.
- There are tests for new business rules (in `packages/core`, no network needed).
- UI text matches the glossary.
