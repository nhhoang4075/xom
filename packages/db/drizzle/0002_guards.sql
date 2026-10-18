-- Business guards that Drizzle cannot declare. Keep this file append-only like every migration.

-- 1. ledger_entries is append-only: no UPDATE ever. (DELETE only happens through FK cascade when a
--    wallet is purged during account/space deletion.)
CREATE OR REPLACE FUNCTION xom_ledger_no_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only; write a reversing entry instead'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ledger_entries_no_update
  BEFORE UPDATE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION xom_ledger_no_update();
--> statement-breakpoint

-- 2. Every live space has exactly one owner. "At most one" is the partial unique index
--    space_members_one_owner; "at least one" is checked at COMMIT by these deferred triggers,
--    so ownership can be transferred inside one transaction.
CREATE OR REPLACE FUNCTION xom_check_space_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sid uuid;
  owners int;
BEGIN
  IF TG_TABLE_NAME = 'spaces' THEN
    sid := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    sid := OLD.space_id;
  ELSE
    sid := NEW.space_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM spaces WHERE id = sid) THEN
    RETURN NULL; -- space itself was deleted
  END IF;
  SELECT count(*) INTO owners FROM space_members WHERE space_id = sid AND role = 'owner';
  IF owners <> 1 THEN
    RAISE EXCEPTION 'space % must have exactly one owner (has %)', sid, owners
      USING ERRCODE = 'integrity_constraint_violation', CONSTRAINT = 'space_exactly_one_owner';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER space_members_owner_check
  AFTER INSERT OR UPDATE OR DELETE ON space_members
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION xom_check_space_owner();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER spaces_owner_check
  AFTER INSERT ON spaces
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION xom_check_space_owner();
