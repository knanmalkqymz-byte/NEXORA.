-- Shadow Code accounts created only by the Discord bot.
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.shadow_discord_accounts (
  discord_id text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shadow_discord_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.shadow_discord_accounts FROM anon, authenticated;
GRANT ALL ON TABLE public.shadow_discord_accounts TO service_role;

NOTIFY pgrst, 'reload schema';
