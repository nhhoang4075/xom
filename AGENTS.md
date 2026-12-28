# AGENTS.md: guide for people and coding agents working on Xóm

Xóm is a 2D virtual space in the browser where a group (class, club, team, group of friends) lives together: working, meeting, doing projects, having fun. Each group has its own **xóm** (space): walk as a character, walk up close to talk, share a whiteboard, share documents, and build the xóm together with Xu.

## Read before working

1. `spec/00-glossary.md`: mandatory. Use exactly the names there for code, tables, messages and UI text.
2. `spec/README.md`: the map of the specs. Read the current spec for the part you are working on.
3. Machine-readable contracts: `packages/protocol` (messages and DTOs), `packages/db` (schema), and `packages/core/src/ports` (ports).

## Rules that must not be broken

- **Do not invent new names.** If a name is missing, add it to the glossary in the same PR.
- **Contract first, code second.** A new message or endpoint must have a Zod schema in `packages/protocol` before an app uses it. A new table must be in `packages/db`.
- **The server decides.** Positions, permissions, Xu and rewards are computed by the server. The client sends intent.
- **Pure core.** `packages/core` does not import SDKs, the DB, Bun, `node:*` or frameworks. SDKs live only in `packages/adapters`. `packages/services` does not import `@nestjs/*`.
- **Saving on the web follows section 6.3 of `spec/10-ui.md`.** Optimistic updates use the shared helper only for the listed low-risk actions; everything else waits for the server.
- **Table ownership follows section 5 of `spec/03-architecture.md`.** Each table has one owning app, with only the listed write-scope exceptions.
- **Imports do not use `../`.** Within a package use `#src/...` (declared in its `package.json` imports); across packages use `@xom/...`; within the same directory use `./...`. Always include the file extension (`.ts`, `.tsx`).
- **Do not punish users.** Do not measure keyboard or mouse activity to score rewards; anti-cheating uses limits and reward caps.

## The spec is the source of truth

Code that diverges from the spec is a bug, even when it runs and tests pass. Do not edit the spec to match the code. The project owner changes the design. Treat only standing owner-approved decisions in `spec/_decisions.md` as current.

- If a spec requirement conflicts with code, report the mismatch and recommend fixing the code.
- If a spec has a contradiction or a design weakness, propose the exact change, reason and trade-offs to the project owner. Wait for approval before implementing it. Record the approved standing decision and its reason in `spec/_decisions.md` in the same PR, then update the spec.
- Before coding, list the concrete spec requirements (values, formulas, algorithms, libraries, protocols, cookie attributes and error codes) and implement them exactly. If a requirement cannot be met, stop and report the blocker. An approved shortcut needs `TODO(spec/xx section y)` in the code and an issue.
- **“Minimal” and “vertical slice” mean fewer features, not different behaviour.**
- A delegation brief quotes the exact spec requirements and forbids unapproved deviations. Report any necessary deviation instead of choosing one.
- Acceptance checks each related spec requirement against the code; tests alone only show that code agrees with itself.
- Review against the current spec and approved decisions. Inspect `git log -p spec/` for changes that may have been made to match existing code.

## Tools and commands

Use Bun for package management, scripts and app code: `bun install`, `bun run`, `bun test` and `bunx`. Do not use npm, pnpm or yarn. Node.js 22 is the only Node version and is used only for tooling that requires it, including Wrangler and Astro development with the Cloudflare adapter. Do not install other Node versions. Use Biome and strict TypeScript.

Local PostgreSQL and Railway use PostgreSQL 18. Tests that touch PostgreSQL use a separate test database, never the development database.

The root workspace includes `apps/*` and `packages/*`. Root scripts are defined in `package.json`:

| Command | Job |
|---|---|
| `bun run dev` | Start the local API, World, Collab and Web services with safe defaults. |
| `bun run check` | Run typecheck, lint and tests. |
| `bun run typecheck` | Type-check every app and package with a `tsconfig.json`. |
| `bun run lint` | Run Biome checks across the repository. |
| `bun run contracts` | Generate `contracts/*` from `packages/protocol`. |
| `bun run db:migrate` | Apply database migrations. |
| `bun run design` | Serve the design tools. |
| `bun run maps:build` / `bun run assets:build` | Build World maps and assets. |
| `bun run assets:publish` | Publish world assets to R2. |
| `bun run code-map` | Generate the local symbol map. |
| `bun run strip-comments` | Run the source comment tool. |
| `bun run keys:access-token` | Generate access-token signing keys. |

## Repo structure

```text
apps/web            Next.js pages and UI; assembles the browser MediaClient and Phaser scene
apps/api            NestJS REST API on Bun
apps/world          Bun.serve WebSocket server and space simulation
apps/collab         Hocuspocus and Yjs for whiteboards and notes
apps/worker         EventBus consumer and BullMQ jobs for rewards, notifications, gatherings, quests, reminders and cleanup
packages/core       Pure business rules, simulation, catalog and ports
packages/protocol   Zod messages, REST DTOs, BusEvent schemas, codec and contract generator
packages/services   Use cases that receive required ports and database dependencies
packages/db         Drizzle schema, migrations and queries
packages/adapters   SDK-backed, local and test implementations of ports
packages/world-view Phaser world rendering and client intent
packages/ui         Shared React components and design tokens
contracts/          Generated OpenAPI, AsyncAPI and JSON Schema
spec/               Current product design and technical contracts
.local/             Archived and explanatory material; local-only and git-excluded
```

`docs/` is used only for the local symbol-map output generated by `bun run code-map`; it is not the archive for old material.

## Where to put files

Follow the current project structure and standing decisions in `spec/_decisions.md`. Do not create a new location if the right one is unclear; ask the project owner.

| Kind of code | Place |
|---|---|
| Pure business rules, numbers and permissions | `packages/core/src/rules`; simulation in `packages/core/src/sim` |
| DTO types, messages and enums | `packages/protocol` (export types with the schema name; responses use `z.output` and requests use `z.input`; code receiving a checked request uses `z.output<typeof X>`) |
| Use cases that read or write data and call ports | `packages/services/src/<domain>/`; take `Pick<Deps, …>` with exactly the dependencies needed |
| Queries without business rules | `packages/db/src/queries` |
| Port implementations using an SDK or a fake | `packages/adapters/src/<port>/<implementation>.ts` |
| REST routes | `apps/api/src/<feature>/` (controller and module); shared infrastructure in `apps/api/src/shared/`; wire ports with their own DI tokens in `apps/api/src/config/tokens.ts` |
| World runtime and realtime messages | `apps/world/src/`; use `packages/services` for database operations and do not import `drizzle-orm` directly |
| Collaboration runtime | `apps/collab/src/` |
| Web pages | `apps/web/src/app/`; do not declare unrelated components in a page file; a page’s own components go in `_components/` |
| Web JSX used across pages | `apps/web/src/components/`; primitives that do not know about Xóm go in `packages/ui` |
| Web Context and its hooks | `apps/web/src/providers/` |
| Reusable Web hooks without Context | `apps/web/src/hooks/` |
| Web code without React | `apps/web/src/lib/` (`lib/api/`, `lib/world/` and pure functions) |

Shared directories are named `shared/`. File names state their responsibility; do not use `common.ts`, `utils.ts`, `helpers.ts`, `http.ts`, `system.ts` or `runtime.ts`. One file, one responsibility.

Use one source for each name: do not redefine types, enums or constants that already exist in another package; import them. File names use kebab-case, component names use PascalCase, and tests live under `test/` in subdirectories matching `src/`.

## Language

Write code, comments, identifiers, error messages, test names, file names, config descriptions, READMEs, specs and agent instructions in English. Vietnamese with full diacritics is for end-user UI strings (including UI copy quoted in the spec), explanatory documents under `.local/` and HTML design files under `design/`. Code comments, when allowed, are English. Do not translate unrelated legacy code in bulk.

Generated local documentation, such as the symbol map, follows its generator and is not edited by hand.
Every delegation brief restates this language rule.

## Commit

Follow Conventional Commits: `<type>(<scope>): <description>`, in English, concise, lowercase, no trailing period, first line at most 72 characters.

- Types: `feat` · `fix` · `refactor` · `perf` · `test` · `docs` · `chore` · `build` · `ci` · `style`.
- Scope: an app or package (`core`, `protocol`, `db`, `ui`, `world-view`, `api`, `world`, `worker`, `collab`, `web`) or `spec`, `design`.
- Contract-breaking changes use `!` and include `BREAKING CHANGE:` in the body.
- Do not add an AI `Co-Authored-By` trailer or a “Generated with…” line.
- Examples: `feat(db): add post audience column`, `fix(world): close stale zone visits on restart`, `docs(spec): add privacy rules for posts`.

## Branches and PRs

- Keep `main` green. Work on a feature branch named `<type>/<scope>-<short-description>`; every change goes through a PR.
- One PR does one thing. Its title follows Conventional Commits and becomes the commit on `main`. The PR body records the feature codes and how to check.
- Merge with squash. Update a branch with `git rebase origin/main`, not by merging `main` into it. If the branch is shared, use `git push --force-with-lease`, never `--force`.
- Do not hand-edit generated `contracts/*`. After rebasing, run `bun run contracts` and commit any generated result.
- Add migrations; do not edit a migration already in `main`. If two PRs add a migration, the later branch drops its migration, rebases and runs `bun run --filter @xom/db generate` for the next sequence number.
- For a `bun.lock` conflict, take the `main` version and run `bun install`.
- Merge after CI’s `check` job is green and one authorized person approves (the project owner or, for an agent PR, the coordinator).
- Do not keep working on a merged branch; start a new branch from `main`.

## Done means

- Before opening or updating a PR, `bun run typecheck`, `bun run lint` and the tests of the changed parts pass locally. The full `bun run check` is not required locally.
- CI’s `check` job runs the full suite and is green before merge.
- Each related spec requirement has been checked against the code.
- Contract and spec changes accompany any behaviour change.
- New business rules have tests in `packages/core` without network access.
- UI text matches the glossary.
