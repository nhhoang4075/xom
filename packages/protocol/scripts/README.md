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

- Only the data fields of declarations go to contracts. `summary`, `audience`, `permission`, `notes` and `description` are Vietnamese prose on purpose and appear as descriptions.
- `x-xom-*` extension fields hold machine values only (ASCII codes, numbers, booleans); prose belongs in `summary` or `description`. `test/contracts.test.ts` checks this.
- The file headers and the OpenAPI and AsyncAPI titles are Vietnamese text kept as data. The header says the files are generated and must not be edited.
- Some descriptive text is written here, not in the schemas: the bearer format note (JWT, EdDSA, 15 minutes), the WebSocket `?token=` note and the bus host name in the AsyncAPI server block. Changing them changes the published contract.

## Testing

Run `bun test` in this package; `test/contracts.test.ts` regenerates in memory and compares it with `contracts/`.
