import { defineRailway, github, preserve, project, service } from "railway/iac";

export const partial = "xom";

const REPOSITORY = "nhhoang4075/xom";
const REGION = "asia-southeast1-eqsg3a";
const WEB_ORIGIN = "https://xom.nguyenhuyhoang.work";
const API_ORIGIN = "https://xom-api.nguyenhuyhoang.work";
const WORLD_URL = "wss://xom-rt.nguyenhuyhoang.work/ws";
const COLLAB_URL = "wss://xom-collab.nguyenhuyhoang.work";
const COLLAB_INTERNAL_URL = `http://\${{collab.RAILWAY_PRIVATE_DOMAIN}}:8080`;
const PORT = "8080";
const POSTGRES_URL =
  "postgresql://" +
  `\${{Postgres.PGUSER}}:\${{Postgres.PGPASSWORD}}@\${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/xom_dev`;
const REDIS_URL_REF = `\${{Redis.REDIS_URL}}`;
const SHARED_WATCH = ["package.json", "bun.lock", "tsconfig.base.json", ".dockerignore"];

const source = () => github(REPOSITORY, { branch: "main", checkSuites: false });

const deploy = (healthcheckPath: string) => ({
  sleepApplication: true,
  healthcheckPath,
  healthcheckTimeout: 120,
  restartPolicyType: "ON_FAILURE" as const,
  restartPolicyMaxRetries: 10,
});

const SERVER_PACKAGES = [
  "packages/adapters/**",
  "packages/core/**",
  "packages/db/**",
  "packages/protocol/**",
  "packages/services/**",
];

export default defineRailway(() => {
  const api = service("api", {
    source: source(),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/api/Dockerfile",
      watchPatterns: ["apps/api/**", ...SERVER_PACKAGES, ...SHARED_WATCH],
    },
    deploy: {
      ...deploy("/v1/health"),
      preDeployCommand: ['sh -c "bun packages/db/src/migrate.ts && bun packages/db/src/seed/items.ts"'],
    },
    variables: {
      API_PORT: PORT,
      DATABASE_URL: POSTGRES_URL,
      EVENT_BUS: "redis",
      RATE_LIMITER: "redis",
      JOB_QUEUE: "bullmq",
      REDIS_URL: REDIS_URL_REF,
      WEB_ORIGIN,
      WORLD_URL,
      API_ORIGIN,
      TRUST_CF_CONNECTING_IP: "false",
      COLLAB_INTERNAL_URL,
      COLLAB_INTERNAL_SECRET: preserve(),
      APP_ENV: preserve(),
      APP_VERSION: preserve(),
      ACCESS_TOKEN_KEYS: preserve(),
      ACCESS_TOKEN_CURRENT_KID: preserve(),
      REFRESH_TOKEN_SECRET: preserve(),
      CURSOR_SECRET: preserve(),
      IDENTITY: preserve(),
      GOOGLE_CLIENT_ID: preserve(),
      GOOGLE_CLIENT_SECRET: preserve(),
      GOOGLE_REDIRECT_URI: preserve(),
      MAILER: preserve(),
      RESEND_API_KEY: preserve(),
      MAIL_FROM: preserve(),
      TURNSTILE_SECRET_KEY: preserve(),
      LIVEKIT_URL: preserve(),
      LIVEKIT_API_KEY: preserve(),
      LIVEKIT_API_SECRET: preserve(),
      OBJECT_STORE: preserve(),
      OBJECT_STORE_SECRET: preserve(),
      OBJECT_STORE_DIR: preserve(),
      R2_ACCOUNT_ID: preserve(),
      R2_ACCESS_KEY_ID: preserve(),
      R2_SECRET_ACCESS_KEY: preserve(),
      R2_BUCKET: preserve(),
    },
    replicas: { [REGION]: 1 },
  });

  const world = service("world", {
    source: source(),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/world/Dockerfile",
      watchPatterns: ["apps/world/**", ...SERVER_PACKAGES, ...SHARED_WATCH],
    },
    deploy: deploy("/health"),
    variables: {
      WORLD_PORT: PORT,
      WORLD_INSTANCE: "world-1",
      DATABASE_URL: POSTGRES_URL,
      EVENT_BUS: "redis",
      REDIS_URL: REDIS_URL_REF,
      WEB_ORIGIN,
      APP_ENV: preserve(),
      LIVEKIT_URL: preserve(),
      LIVEKIT_API_KEY: preserve(),
      LIVEKIT_API_SECRET: preserve(),
      OBJECT_STORE: preserve(),
      R2_ACCOUNT_ID: preserve(),
      R2_ACCESS_KEY_ID: preserve(),
      R2_SECRET_ACCESS_KEY: preserve(),
      R2_BUCKET: preserve(),
    },
    replicas: { [REGION]: 1 },
  });

  const collab = service("collab", {
    source: source(),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/collab/Dockerfile",
      watchPatterns: ["apps/collab/**", ...SERVER_PACKAGES, ...SHARED_WATCH],
    },
    deploy: deploy("/health"),
    variables: {
      COLLAB_PORT: PORT,
      COLLAB_INSTANCE: "collab-1",
      COLLAB_JWKS_URL: `${API_ORIGIN}/.well-known/jwks.json`,
      DATABASE_URL: POSTGRES_URL,
      EVENT_BUS: "redis",
      REDIS_URL: REDIS_URL_REF,
      COLLAB_INTERNAL_SECRET: preserve(),
      APP_ENV: preserve(),
    },
    replicas: { [REGION]: 1 },
  });

  const worker = service("worker", {
    source: source(),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/worker/Dockerfile",
      watchPatterns: ["apps/worker/**", ...SERVER_PACKAGES, ...SHARED_WATCH],
    },
    deploy: {
      sleepApplication: false,
      restartPolicyType: "ON_FAILURE" as const,
      restartPolicyMaxRetries: 10,
    },
    variables: {
      DATABASE_URL: POSTGRES_URL,
      EVENT_BUS: "redis",
      JOB_QUEUE: "bullmq",
      REDIS_URL: REDIS_URL_REF,
      APP_ENV: "production",
      WORKER_CONSUMER: "worker-1",
    },
    replicas: { [REGION]: 1 },
  });

  const web = service("web", {
    source: source(),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/web/Dockerfile",
      watchPatterns: [
        "apps/web/**",
        "packages/adapters/**",
        "packages/core/**",
        "packages/protocol/**",
        "packages/ui/**",
        "packages/world-view/**",
        ...SHARED_WATCH,
      ],
    },
    deploy: deploy("/health"),
    variables: {
      WEB_PORT: PORT,
      NEXT_PUBLIC_API_URL: API_ORIGIN,
      NEXT_PUBLIC_COLLAB_URL: COLLAB_URL,
      NEXT_PUBLIC_GOOGLE_LOGIN: "off",
      NEXT_PUBLIC_FILES_URL: preserve(),
      NEXT_PUBLIC_ASSETS_URL: preserve(),
    },
    replicas: { [REGION]: 1 },
  });

  return project("xom", {
    resources: [web, api, world, collab, worker],
  });
});
