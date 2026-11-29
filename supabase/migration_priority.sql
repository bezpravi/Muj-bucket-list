-- Spusť v Supabase Dashboard > SQL Editor před nasazením nové verze.
-- Pokud sloupec priority již existuje (podle původního schema.sql existuje), příkaz jej nezmění.
ALTER TABLE public.places
  ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 2;

ALTER TABLE public.places
  DROP CONSTRAINT IF EXISTS places_priority_check;

ALTER TABLE public.places
  ADD CONSTRAINT places_priority_check CHECK (priority BETWEEN 1 AND 3);
