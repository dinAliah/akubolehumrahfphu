-- Run once in Supabase → SQL Editor.

-- Profiles ------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  phone       text,
  umrah_date  date
);
alter table public.profiles enable row level security;
create policy "own profile read"   on public.profiles for select using (auth.uid() = id);
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);

-- Purchases (written ONLY by the webhook using the service-role key) ----
create table if not exists public.purchases (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  stripe_session_id text not null unique,
  amount_sen        integer,
  currency          text,
  status            text not null default 'paid',
  created_at        timestamptz not null default now()
);
alter table public.purchases enable row level security;
create policy "own purchases read" on public.purchases for select using (auth.uid() = user_id);
-- no insert/update policy on purpose: browsers cannot grant themselves access.

-- Private storage bucket for the paid files ------------------------------
insert into storage.buckets (id, name, public) values ('content', 'content', false)
on conflict (id) do nothing;

create policy "paid members can read content"
on storage.objects for select to authenticated
using (
  bucket_id = 'content'
  and exists (select 1 from public.purchases p where p.user_id = auth.uid() and p.status = 'paid')
);
-- Upload files via the Supabase dashboard (Storage → content) using the paths in js/content.js.
