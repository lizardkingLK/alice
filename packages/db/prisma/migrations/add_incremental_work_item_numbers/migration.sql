-- GI-685: database-managed, project-scoped work item numbers.
--
-- Deployment requires an application write fence. The migration takes locks
-- in projects -> work_items order after in-flight writers have drained. A
-- five-second lock timeout makes failure safe instead of waiting indefinitely.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '0';

LOCK TABLE public.projects IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.work_items IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.projects
  ADD COLUMN last_work_item_number INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.work_items
  ADD COLUMN work_item_number INTEGER DEFAULT 0;

-- Include active and archived rows. UUID is the deterministic tie-breaker for
-- rows that share created_at.
WITH numbered AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY project_id
      ORDER BY created_at, id
    )::INTEGER AS work_item_number
  FROM public.work_items
)
UPDATE public.work_items AS work_item
SET work_item_number = numbered.work_item_number
FROM numbered
WHERE work_item.id = numbered.id;

UPDATE public.projects AS project
SET last_work_item_number = COALESCE(project_max.maximum_number, 0)
FROM (
  SELECT
    project.id AS project_id,
    MAX(work_item.work_item_number)::INTEGER AS maximum_number
  FROM public.projects AS project
  LEFT JOIN public.work_items AS work_item
    ON work_item.project_id = project.id
  GROUP BY project.id
) AS project_max
WHERE project.id = project_max.project_id;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_last_work_item_number_nonnegative
  CHECK (last_work_item_number >= 0);

ALTER TABLE public.work_items
  ADD CONSTRAINT work_items_work_item_number_positive
  CHECK (work_item_number > 0),
  ADD CONSTRAINT work_items_project_id_work_item_number_key
  UNIQUE (project_id, work_item_number);

CREATE FUNCTION public.allocate_work_item_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.project_id IS NOT DISTINCT FROM OLD.project_id
  THEN
    IF NEW.work_item_number IS DISTINCT FROM OLD.work_item_number THEN
      RAISE EXCEPTION 'work item number cannot be changed within a project'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  -- INSERT and cross-project UPDATE both allocate from the destination. Any
  -- caller-supplied value, including Prisma's DEFAULT 0 placeholder, is ignored.
  UPDATE public.projects
  SET last_work_item_number = last_work_item_number + 1
  WHERE id = NEW.project_id
  RETURNING last_work_item_number INTO NEW.work_item_number;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'cannot allocate work item number: project % does not exist',
      NEW.project_id
      USING ERRCODE = '23503';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.allocate_work_item_number()
  FROM PUBLIC;

-- Repository default privileges grant new routines to Supabase API roles.
-- Trigger execution does not require the row-writing role to retain EXECUTE.
DO $block$
DECLARE
  role_name NAME;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
    'anon'::NAME,
    'authenticated'::NAME,
    'service_role'::NAME
  ] LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_catalog.pg_roles
      WHERE rolname = role_name
    ) THEN
      EXECUTE pg_catalog.format(
        'REVOKE ALL PRIVILEGES ON FUNCTION public.allocate_work_item_number() FROM %I',
        role_name
      );
    END IF;
  END LOOP;
END;
$block$;

CREATE TRIGGER work_items_allocate_number_biu
  BEFORE INSERT OR UPDATE OF project_id, work_item_number
  ON public.work_items
  FOR EACH ROW
  EXECUTE FUNCTION public.allocate_work_item_number();

ALTER TABLE public.work_items
  ALTER COLUMN work_item_number SET NOT NULL;

COMMIT;
