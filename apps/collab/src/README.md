# apps/collab/src

| File | What it is |
| --- | --- |
| `main.ts` | Entry point: loads the config, starts the server and stops it on `SIGINT` or `SIGTERM`. |
| `server.ts` | `startCollab` runs the `Hocuspocus` class on `Bun.serve` through the `crossws` Bun adapter. Hocuspocus gets a small socket object that calls `peer.send` and `peer.close`: `peer.websocket` is a proxy, and calling Bun's socket methods through it throws `ERR_INVALID_THIS`. A plain HTTP request answers `ok`. `refuseEveryConnection` refuses every connection. `closeUser(spaceId, userId, reason)` closes that person's connections on every document of the space and returns how many it closed. |
| `authentication.ts` | `boardAuthentication`: the `onAuthenticate` hook. Calls `authenticateBoardConnection` once per connection, sets `readOnly` for a guest and keeps `userId` and `spaceId` in the connection context. A refusal reaches the client as `token_expired`, `unauthenticated`, `forbidden` or `doc_not_found`; any other error is rethrown. |
| `member-eviction.ts` | `evictMembersOnChange`: subscribes to `member.left`, `member.updated` and `space.deleted` (group `collab:<instance>`) and calls `closeUser` (or `closeSpace` for a deleted xóm), so a removed or banned person loses access within 2 seconds (F-ADM-05) and a changed role takes effect on reconnect. |
| `board-storage.ts` | `boardStorage`: Hocuspocus hooks that load and store a board through a `BoardStore` and remember who changed it since the last save. `BOARD_DEBOUNCE_MS` 2000 and `BOARD_MAX_DEBOUNCE_MS` 10000 are the defaults (F-COL-02); tests pass a smaller `BoardTiming`. `boardStoreOf` builds the store from the services. |
