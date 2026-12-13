FROM oven/bun:1.4.3-slim

WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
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
RUN bun install --frozen-lockfile --filter @xom/web

COPY packages/adapters packages/adapters
COPY packages/core packages/core
COPY packages/protocol packages/protocol
COPY packages/ui packages/ui
COPY packages/world-view packages/world-view
COPY apps/web apps/web

ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_ASSETS_URL
ARG NEXT_PUBLIC_COLLAB_URL
ARG NEXT_PUBLIC_COFFEE_RADIO_YOUTUBE_URL
ARG NEXT_PUBLIC_GOOGLE_LOGIN
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_ASSETS_URL=$NEXT_PUBLIC_ASSETS_URL
ENV NEXT_PUBLIC_COLLAB_URL=$NEXT_PUBLIC_COLLAB_URL
ENV NEXT_PUBLIC_COFFEE_RADIO_YOUTUBE_URL=$NEXT_PUBLIC_COFFEE_RADIO_YOUTUBE_URL
ENV NEXT_PUBLIC_GOOGLE_LOGIN=$NEXT_PUBLIC_GOOGLE_LOGIN
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

WORKDIR /app/apps/web
RUN bunx next build
RUN chown -R bun:bun /app
USER bun
CMD ["bun", "run", "start"]
