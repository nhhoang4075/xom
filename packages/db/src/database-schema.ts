const SCHEMA_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

export function resolveDatabaseSchema(value = process.env.DATABASE_SCHEMA): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (!SCHEMA_NAME.test(value)) {
    throw new Error(`DATABASE_SCHEMA "${value}" is invalid: it must match ${SCHEMA_NAME.source}`);
  }
  return value;
}
