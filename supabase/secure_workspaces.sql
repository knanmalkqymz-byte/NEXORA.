-- NEXORA workspace persistence and per-user isolation.
-- Run this entire script once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.nexora_workspaces (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.nexora_workspaces ENABLE ROW LEVEL SECURITY;

-- Remove older policies so only the owner-scoped policies below remain.
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'nexora_workspaces'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.nexora_workspaces', p.policyname);
  END LOOP;
END $$;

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
-- Refresh PostgREST's schema cache so the app can discover the table immediately.
NOTIFY pgrst, 'reload schema';
