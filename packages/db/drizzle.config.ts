import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // generate does not connect; this is only used by `drizzle-kit studio/check`
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgresql://localhost/xom_dev" },
  strict: true,
  casing: "snake_case",
});
