import { createDb, runMigrations, schema } from "@xom/db";
import { SQL } from "bun";

export { createDb, schema };

/** Recreate the suite's database and run migrations. `suffix` keeps suites in one run from colliding. */
export async function runMigrationsFor(suffix = "svc"): Promise<string> {
  const name = `${process.env.TEST_DB_NAME ?? "xom_services_test"}_${suffix}`;
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
  const admin = new SQL(adminUrl, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${name}`);
  await admin.close();
  const url = adminUrl.replace(/\/[^/]*$/, `/${name}`);
  await runMigrations(url);
  return url;
}
