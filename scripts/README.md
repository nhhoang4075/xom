# scripts

Purpose: developer tools for the Xóm repo, run from the root `package.json`: local dev stack, docs generator, map generator, comment tooling and workspace typecheck.

## Files

| File | Command | What it does |
|---|---|---|
| `dev.ts` | `bun run dev` | Starts `apps/api`, `apps/world`, `apps/collab` and `apps/web` together with safe local defaults, and a dev mailbox page |
| `assets-publish.ts` | `bun run assets:publish` | Uploads only `team_office-*.png`, `team_office/items/*.png`, `art/*.png` and `avatars/<layer>/*.png` from `apps/web/public/world/` to `R2_ASSETS_BUCKET` under `world/`; validates every key before uploading and sets `Cache-Control: public, max-age=3600` |
| `assets-publish.test.ts` | `bun test scripts` | Offline tests for accepted asset paths, validation before upload, content types, cache control, empty folder refusal and credential redaction |
| `code-map.ts` | `bun run code-map` | Writes `docs/code/symbols.html`: every exported symbol of `apps/*` and `packages/*`, with the file description from the folder README |
| `design-server.ts` | `bun run design` | Serves the `design/` tools on http://127.0.0.1:4399 (with the private art folder) and saves the drawing tool straight into the repo: `PUT /api/collision-export` writes `design/collision-export.team_office.json`, then runs the map generator, the formatter and `maps:build` |
| `gen-team-office-map.ts` | `bun run scripts/gen-team-office-map.ts` | Generates `packages/core/src/sim/maps/team-office.data.ts` from the design files, including the door bindings and the built-in items (`team-office-data.ts`: `buildBuiltinItems`, `bindTemplateObjects`, `itemTile`) |
| `door-binding.ts` | (used by the generator) | `deriveDoorBindings`: the area and zone each door belongs to, from the door trigger, the area gate rects and the zone rects; throws on ambiguity |
| `door-binding.test.ts` | `bun test scripts` | Tests of `deriveDoorBindings`, including the failure messages |
| `strip-comments.ts` | `bun run strip-comments <path...> [--write] [--check] [--record <file.md>]` | Removes comments from `.ts` and `.tsx` files, with an optional record of what was removed |
| `strip-comments.test.ts` | `bun test scripts` | Tests of the comment tool |
| `comment-rule.test.ts` | `bun test scripts` | Fails when a `.ts` or `.tsx` file outside `comment-baseline.txt` has a comment, or a file inside it has more comments than its recorded count |
| `comment-baseline.txt` | (read by the test) | One line per file that still has comments: `path count`; it only shrinks |
| `gate-opening.ts` | (used by the generator) | `extendGateThroughOpening`: widens an area gate over the walkable tiles beside it in the wall line |
| `gate-opening.test.ts` | `bun test scripts` | Tests of the gate extension |
| `typecheck.ts` | `bun run typecheck` | Runs `tsc --noEmit` in every `apps/*` and `packages/*` folder that has a `tsconfig.json` |

## dev.ts

- Defaults: web 3000, api 3001, world 3002, collab 3003, dev mailbox 3009. Override with `WEB_PORT`, `API_PORT`, `WORLD_PORT`, `COLLAB_PORT`, `DEV_MAILBOX_PORT`.
- Needs Postgres with a migrated `DATABASE_URL` (default `postgresql://localhost:5432/xom_dev`): `createdb xom_dev && bun run db:migrate`.
- Sets `APP_ENV=dev`, `IDENTITY=fake`, `MAILER=console`. Values already set in the environment, or in `.env` (which Bun loads), win.
- `ACCESS_TOKEN_KEYS` unset: the api signs access tokens with an ephemeral Ed25519 key (dev and test only).
- The api runs from the repo root, because Bun reads `experimentalDecorators` from the cwd's `tsconfig.json`.
- If one app dies, the script stops the others: a half-working stack is treated as a broken setup.
- Magic links are read from the api log (`[mail] magic link for ...`) and shown on the dev mailbox page. The page keeps the latest 50 links and reloads every 3 seconds. ANSI colour codes are stripped before matching. This is the only place with a dev mailbox; a deployed app has nothing like it.

## code-map.ts

- Lists the exported symbols, skipping test files and `.d.ts`. The page text is in Vietnamese by design (`AGENTS.md`: `docs/` is written in Vietnamese).
- Symbol ids: a name declared in only one file uses the name as id. Later declarations of the same name get a kind suffix. A name found in several files includes the file path.
- A file's description is its row in the `README.md` of the same folder (the row whose first cell contains the file name in backticks). A file without a row shows as not described.
- `docs/` is not in git: the output exists only on the machine that ran the command.

## comment-rule.test.ts

- Runs in `bun run check`, so CI rejects a new code comment. Allowed comments are the ones `strip-comments.ts` keeps.
- A file listed in `comment-baseline.txt` whose comment count dropped, or that no longer has comments or no longer exists, also fails the test: lower the count or remove its line in the same change. Never raise a count and do not add lines.

## gen-team-office-map.ts

- Walls block by their drawn shapes (`spec/12-world.md` §4.3a), not by tiles. Only the void outside the building blocks by tile.
- Items without a collider and without a door do not block, so they are left out.
- Each door gets `areaKey` and `zoneKey` (`door-binding.ts`): the area whose gate rect contains the centre of the door's first interact shape, and the zone within the shape's reach. Two candidates, or a gate within reach that does not contain the centre, stop the run with a message that names the door. The generator and `door-binding.ts` import the pure geometry of `packages/core` through `@xom/core/sim/shapes` and `@xom/core/sim/map` (a root `devDependency`); they avoid `@xom/core/sim`, whose index loads the generated data file the generator writes; the format step (`bunx biome format --write`) must follow the run.
- Each area gate is extended along the wall line by `gate-opening.ts` (`extendGateThroughOpening`): adjacent tiles where a foot box can still stand are added, a tile blocked at all three probe heights stops it, and more than two added tiles is an error. Tests: `gate-opening.test.ts`.
- The generated file has no comments. Do not edit it by hand; its sources and purpose are in `packages/core/src/sim/maps/README.md`.

## strip-comments.ts

- Modes: default is a dry run. `--write` strips, `--check` reports remaining comments and disagreements between the AST and a line regex, `--record` writes the removed comments to a Markdown file. The record is written before stripping.
- Kept comments (never removed): those containing `biome-ignore`, `@ts-expect-error`, `@ts-ignore` or `TODO(spec`. Also the `use client` directive.
- Skips `node_modules`, `.claude`, `.git`, `contracts`, `docs` and `packages/db/drizzle`.
- Regex disagreements can be false positives: text inside a template literal (generated HTML or file headers) looks like a comment to the regex but is not one to the AST.

## typecheck.ts

- Runs inside each workspace folder so the pinned TypeScript version of that package is used. Exits 1 when any workspace fails.

## Testing

`bun test scripts` runs `strip-comments.test.ts`. The other scripts have no tests; `bun run check` covers the repo's typecheck and lint.
