-- Run in Supabase → SQL Editor. Safe to run again (idempotent), also on top of the earlier Stripe version.

-- Profiles ------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  phone       text,
  umrah_date  date
);
alter table public.profiles enable row level security;
drop policy if exists "own profile read"   on public.profiles;
drop policy if exists "own profile insert" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile read"   on public.profiles for select using (auth.uid() = id);
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);

-- Orders: created by /api/checkout, updated by /api/onpay-webhook (service-role key only) ----
-- RLS is ON with NO policies, so browsers (anon / authenticated keys) can never read or write it.
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  ref            text not null unique,                 -- random 128-bit reference shown only to the buyer
  email          text not null,
  name           text,
  phone          text,
  amount_sen     integer not null check (amount_sen > 0),
  currency       text not null default 'MYR',
  status         text not null default 'pending' check (status in ('pending','paid','failed','expired')),
  onpay_invoice  text,
  ip_hash        text,                                 -- salted hash, not the IP itself
  created_at     timestamptz not null default now(),
  paid_at        timestamptz
);
create index if not exists orders_email_status_idx on public.orders (email, status, created_at desc);
create index if not exists orders_invoice_idx on public.orders (email, onpay_invoice);
alter table public.orders enable row level security;

-- Purchases: written ONLY by the webhook. Access is tied to the buyer's verified e-mail. -------
create table if not exists public.purchases (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid references auth.users(id) on delete cascade,
  stripe_session_id text,
  amount_sen        integer,
  currency          text,
  status            text not null default 'paid',
  created_at        timestamptz not null default now()
);
-- upgrade from the Stripe-era table
alter table public.purchases add column if not exists email    text;
alter table public.purchases add column if not exists order_id uuid references public.orders(id) on delete set null;
alter table public.purchases alter column user_id drop not null;
alter table public.purchases alter column stripe_session_id drop not null;
create unique index if not exists purchases_order_id_key on public.purchases (order_id);
create index if not exists purchases_email_idx on public.purchases (lower(email));
alter table public.purchases enable row level security;
drop policy if exists "own purchases read" on public.purchases;
create policy "own purchases read" on public.purchases for select to authenticated
using (auth.uid() = user_id or lower(email) = lower(auth.jwt() ->> 'email'));
-- no insert/update policy on purpose: browsers cannot grant themselves access.
-- IMPORTANT: keep Authentication → Providers → Email → "Confirm email" ENABLED,
-- otherwise someone could sign up with another person's e-mail address.

-- Private storage bucket for the paid files ------------------------------
insert into storage.buckets (id, name, public) values ('content', 'content', false)
on conflict (id) do nothing;

drop policy if exists "paid members can read content" on storage.objects;
create policy "paid members can read content"
on storage.objects for select to authenticated
using (
  bucket_id = 'content'
  and exists (
    select 1 from public.purchases p
    where p.status = 'paid'
      and (p.user_id = auth.uid() or lower(p.email) = lower(auth.jwt() ->> 'email'))
  )
);
-- Upload files via the Supabase dashboard (Storage → content) using the paths in js/content.js.

-- ═══════════════════════════════════════════════════════════════════════
-- AGENTS (resellers): each agent gets their own storefront at /a/<slug>.
-- Every read/write goes through /api/agent and /api/shop using the service-role key,
-- so RLS is ON with NO policies: browsers can never touch these tables directly.
-- ═══════════════════════════════════════════════════════════════════════
create table if not exists public.agents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null unique references auth.users(id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  brand       text not null,
  whatsapp    text,
  status      text not null default 'pending' check (status in ('pending','active','suspended')),
  created_at  timestamptz not null default now()
);
alter table public.agents enable row level security;

-- draft = what the agent is editing; published = what visitors see (copied only by /api/agent?action=publish)
create table if not exists public.agent_pages (
  agent_id      uuid primary key references public.agents(id) on delete cascade,
  draft         jsonb not null default '{}'::jsonb,
  published     jsonb,
  published_at  timestamptz,
  updated_at    timestamptz not null default now()
);
alter table public.agent_pages enable row level security;

-- which agent sold it, and what FPHU's base price was at the time (margin = amount_sen - base_sen)
alter table public.orders add column if not exists agent_id uuid references public.agents(id) on delete set null;
alter table public.orders add column if not exists base_sen integer;
create index if not exists orders_agent_idx on public.orders (agent_id, status, created_at desc);

-- public bucket for agent images (viewing is public; uploads happen only through /api/agent with validation)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agent-assets', 'agent-assets', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
