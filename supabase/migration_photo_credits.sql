-- Spusť v Supabase Dashboard > SQL Editor před nasazením této verze.
-- Uchovává autora, licenci a zdroj fotografií importovaných z Wikimedia Commons.
ALTER TABLE public.places
  ADD COLUMN IF NOT EXISTS photo_credits jsonb NOT NULL DEFAULT '[]'::jsonb;
