# apps/collab/src

| File | What it is |
| --- | --- |
| `main.ts` | Entry point: loads the config, starts the server and stops it on `SIGINT` or `SIGTERM`. |
| `server.ts` | `startCollab` runs the `Hocuspocus` class on `Bun.serve` through the `crossws` Bun adapter. Hocuspocus gets a small socket object that calls `peer.send` and `peer.close`: `peer.websocket` is a proxy, and calling Bun's socket methods through it throws `ERR_INVALID_THIS`. A plain HTTP request answers `ok`. `refuseEveryConnection` is the hook set used while there is no authentication. |
| `board-storage.ts` | `boardStorage`: Hocuspocus hooks that load and store a board and remember who changed it since the last save (debounce 2000 ms, at most 10000 ms). Not wired in `main.ts` until the permission check exists. |
