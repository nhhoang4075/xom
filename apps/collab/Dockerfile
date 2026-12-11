FROM oven/bun:1.4.3-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json bun.lock tsconfig.base.json tsconfig.json ./
COPY apps/api/package.json apps/api/
COPY apps/collab/package.json apps/collab/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY apps/world/package.json apps/world/
COPY packages/adapters/package.json packages/adapters/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/protocol/package.json packages/protocol/
COPY packages/services/package.json packages/services/
COPY packages/ui/package.json packages/ui/
COPY packages/world-view/package.json packages/world-view/
RUN bun install --frozen-lockfile --production --filter @xom/collab

COPY --chown=bun:bun packages/adapters packages/adapters
COPY --chown=bun:bun packages/core packages/core
COPY --chown=bun:bun packages/db packages/db
COPY --chown=bun:bun packages/protocol packages/protocol
COPY --chown=bun:bun packages/services packages/services
COPY --chown=bun:bun apps/collab apps/collab
USER bun
CMD ["bun", "apps/collab/src/main.ts"]
