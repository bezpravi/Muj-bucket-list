-- Spusť celý skript v Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) <= 140),
  country text,
  locality text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  category text not null default 'Ostatní',
  priority integer not null default 2 check (priority between 1 and 3),
  visit_status text not null default 'planned'
    check (visit_status in ('planned', 'considering', 'visited')),
  visited_at date,
  source_url text,
  notes text,
  photo_credits jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists places_user_id_idx on public.places(user_id);
create index if not exists places_user_created_idx on public.places(user_id, created_at desc);

alter table public.places enable row level security;

drop policy if exists "Users can read their own places" on public.places;
create policy "Users can read their own places"
  on public.places for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own places" on public.places;
create policy "Users can insert their own places"
  on public.places for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own places" on public.places;
create policy "Users can update their own places"
  on public.places for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own places" on public.places;
create policy "Users can delete their own places"
  on public.places for delete to authenticated
  using (auth.uid() = user_id);

-- Fotky a další tabulky přidáme v navazující etapě.


-- Soukromé úložiště fotografií. Každý uživatel vidí pouze složky se svým user_id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('place-photos', 'place-photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/gif','image/heic'])
on conflict (id) do update set public = false, file_size_limit = 10485760;

drop policy if exists "Users can read their own place photos" on storage.objects;
create policy "Users can read their own place photos" on storage.objects
for select to authenticated using (bucket_id = 'place-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can upload their own place photos" on storage.objects;
create policy "Users can upload their own place photos" on storage.objects
for insert to authenticated with check (bucket_id = 'place-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own place photos" on storage.objects;
create policy "Users can delete their own place photos" on storage.objects
for delete to authenticated using (bucket_id = 'place-photos' and (storage.foldername(name))[1] = auth.uid()::text);
