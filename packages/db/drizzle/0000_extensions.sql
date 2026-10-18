-- UUIDv7 generator for PostgreSQL 17 (PG 18 ships a built-in pg_catalog.uuidv7(), which then takes precedence).
-- Apps normally generate ids themselves (Bun.randomUUIDv7()); this default serves SQL-only writers.
CREATE OR REPLACE FUNCTION public.uuidv7() RETURNS uuid
LANGUAGE sql VOLATILE PARALLEL SAFE AS $$
  SELECT encode(
    set_bit(
      set_bit(
        overlay(uuid_send(gen_random_uuid())
                placing substring(int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
                FROM 1 FOR 6),
        52, 1),
      53, 1),
    'hex')::uuid;
$$;
