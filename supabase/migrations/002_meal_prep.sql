-- ============================================================
-- CATATIN — Modul Meal Prep (Catering Cece Marlika)
-- Jalankan di Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Settings & Secret Share Link untuk Portal Minimalis Cece Marlika
create table if not exists public.meal_prep_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  caterer_name text not null default 'Cece Marlika',
  share_token text not null unique,
  share_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Batches (Batch 1, Batch 2, dst. dengan Kuota Makan)
create table if not exists public.meal_prep_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  period_label text not null default '',
  total_quota int not null default 14 check (total_quota > 0 and total_quota <= 200),
  is_active boolean not null default true,
  sort_order int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Meal Slots (No, Tanggal, Waktu Makan, Menu, Status, Selesai)
create table if not exists public.meal_prep_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null references public.meal_prep_batches(id) on delete cascade,
  slot_number int not null check (slot_number > 0),
  meal_date date,
  meal_time text not null default 'Siang' check (meal_time in ('Pagi', 'Siang', 'Malam', 'Snack')),
  menu text not null,
  status text not null default 'Belum' check (status in ('Belum', 'Dimasak', 'Terkirim')),
  is_done boolean not null default false,
  notes text not null default '',
  created_by text not null default 'owner' check (created_by in ('owner', 'caterer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Catatan Hari Libur Masak (Kuota Aman)
create table if not exists public.meal_prep_holidays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null references public.meal_prep_batches(id) on delete cascade,
  holiday_date date not null,
  reason text not null default '',
  created_by text not null default 'owner' check (created_by in ('owner', 'caterer')),
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_mp_batches_user on public.meal_prep_batches (user_id, is_active desc, sort_order desc);
create index if not exists idx_mp_slots_batch on public.meal_prep_slots (batch_id, slot_number asc);
create index if not exists idx_mp_holidays_batch on public.meal_prep_holidays (batch_id, holiday_date asc);
create index if not exists idx_mp_settings_token on public.meal_prep_settings (share_token);

-- Row Level Security (strict owner isolation; portal token validated server-side ONLY on these 4 tables)
alter table public.meal_prep_settings enable row level security;
alter table public.meal_prep_batches enable row level security;
alter table public.meal_prep_slots enable row level security;
alter table public.meal_prep_holidays enable row level security;

create policy "owner_all_mp_settings" on public.meal_prep_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_mp_batches" on public.meal_prep_batches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_mp_slots" on public.meal_prep_slots
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_mp_holidays" on public.meal_prep_holidays
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
