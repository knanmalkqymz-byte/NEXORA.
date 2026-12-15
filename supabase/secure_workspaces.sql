-- NEXORA workspace isolation: run this in Supabase SQL Editor.
-- This replaces existing policies on this table so no older permissive policy remains.
DO $$
DECLARE p record;
BEGIN
  IF to_regclass('public.nexora_workspaces') IS NULL THEN
    RAISE EXCEPTION 'public.nexora_workspaces does not exist';
  END IF;
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'nexora_workspaces'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.nexora_workspaces', p.policyname);
  END LOOP;
END $$;

ALTER TABLE public.nexora_workspaces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.nexora_workspaces FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.nexora_workspaces TO authenticated;

CREATE POLICY "workspace_select_own"
ON public.nexora_workspaces FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "workspace_insert_own"
ON public.nexora_workspaces FOR INSERT TO authenticated
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "workspace_update_own"
ON public.nexora_workspaces FOR UPDATE TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "workspace_delete_own"
ON public.nexora_workspaces FOR DELETE TO authenticated
USING ((SELECT auth.uid()) = user_id);
