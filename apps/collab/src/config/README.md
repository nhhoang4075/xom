# config

| File | What it is |
| --- | --- |
| `config.ts` | `loadConfig`: reads `APP_ENV` and `COLLAB_PORT` (default 3003). Throws on an invalid port. Also `COLLAB_INTERNAL_SECRET` (optional; unset means every internal call is refused). |
