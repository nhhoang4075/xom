# World tests

Purpose: suites for `src/world/`. The rules are in `src/world/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `connection-token.test.ts` | Postgres, suffix `world_connection_token` | Issuing and consuming a ConnectionToken once; a ban written before the member row is removed makes an old token stop working; a token issued in that window is refused too; after the member row is gone no token is issued and an invite is refused; a removal without ban is refused until a valid invite brings the user back. |
| `dm.test.ts` | Postgres, suffix `world_dm` | `checkDm`: unknown or deleted recipient `not_found`; default `shared_spaces` forbidden until the users share a space; `everyone` allowed and `nobody` forbidden; `following` only when the recipient follows the sender. |

## Testing

`bun test packages/services/test/world`, or `bun run check`.
