export const migrationConfig = {
  migrationsFolder: Bun.fileURLToPath(new URL("../drizzle", import.meta.url)),
  migrationsSchema: "drizzle",
  migrationsTable: "__drizzle_migrations",
};
