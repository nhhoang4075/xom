# scripts

Purpose: `gen-contracts.ts` turns the zod schemas, the message and event definitions and the endpoint declarations into the generated files under the repo's `contracts/` folder: `openapi.yaml` (OpenAPI 3.1, REST), `asyncapi.yaml` (AsyncAPI 3.0, world WebSocket and the bus) and `schemas/*.json` (JSON Schema 2020-12, one file per public schema name).

## Usage

- `bun run contracts` at the repo root, or `bun run --filter @xom/protocol gen`, writes the files.
- Never edit `contracts/` by hand. The test in `test/contracts.test.ts` fails when the disk differs from `generateContracts()`.

## How it works

- `generateContracts()` returns a map of relative path to content and writes nothing. `writeContracts(dir)` writes it and deletes `schemas/*.json` files that are no longer generated.
- Importing the modules registers the names: `messageDefs` and `busEventDefs` build the AsyncAPI channels, `endpoints` builds the OpenAPI paths. `#src/world/collision.ts` is imported explicitly because nothing above reaches it.
- `registerAnonymous()` gives unnamed request bodies and responses a name derived from `operationId` (`<Operation>Body`, `<Operation>Response`) so every `$ref` resolves. Endpoints with `contentType` (for example calendar feeds) are not registered as responses.
- Schemas are converted to JSON Schema with `io: "input"` (see `registrySchemas`).

## Contract rules the generator enforces

- Only the data fields of declarations go to contracts. `summary`, `audience`, `permission`, `notes` and `description` are English prose and appear as descriptions.
- `x-xom-*` extension fields hold machine values only (ASCII codes, numbers, booleans); prose belongs in `summary` or `description`. `test/contracts.test.ts` checks this.
- The file header says the files are generated and must not be edited. The OpenAPI and AsyncAPI titles carry the product name.
- Some descriptive text is written here, not in the schemas: the bearer format note (JWT, EdDSA, 15 minutes), the WebSocket `?token=` note and the bus host name in the AsyncAPI server block. Changing them changes the published contract.

## gen-timezones.ts

- `bun run --filter @xom/protocol gen:timezones` writes `src/timezones.ts`: `TIMEZONES`, the IANA names that `TimeZone` accepts, sorted, plus `UTC`, and `TIMEZONE_ALIASES` from the `aliases` table in the script. The script fails when an alias points to a name outside `zone.tab` or is itself a canonical name. To add an alias, add it to that table and rerun the script.
- It reads tzdata's `zone.tab` from `/usr/share/zoneinfo` (or `ZONEINFO_DIR`) and keeps the canonical names tied to a country. It prints the count and the tzdata version (`+VERSION`, `unknown` when the folder has none, as on Debian and Ubuntu).
- The list is fixed in the repo instead of read from `Intl.supportedValuesOf("timeZone")`, whose result changes with the OS and the ICU version (macOS accepts `Asia/Saigon` and rejects `Asia/Ho_Chi_Minh`, Linux the opposite).
- Only add names: never drop a name that is already in the list. `Space.timezone` in responses is checked against it, so a stored value whose name disappeared would make those responses fail. After running the script, check the diff of `src/timezones.ts` has no removed line.
- Do not edit `src/timezones.ts` by hand.

## Testing

Run `bun test` in this package; `test/contracts.test.ts` regenerates in memory and compares it with `contracts/`. `test/space-settings.test.ts` checks the time zone list (no duplicates, `Asia/Ho_Chi_Minh` and `UTC` present, `Asia/Saigon` absent) and the alias table (each alias points to a listed name and is not one itself).
