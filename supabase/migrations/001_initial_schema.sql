-- ============================================================
-- CATATIN — Initial Database Schema & Row Level Security
-- Jalankan di Supabase Dashboard -> SQL Editor
-- ============================================================

create extension if not exists "pgcrypto";

-- 1. Categories (6 Core Smart Modules + Unlimited Custom Categories)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  name text not null,
  icon text not null default 'FileText',
  color text not null default 'slate',
  template_type text not null check (
    template_type in (
      'core_journal',
      'core_finance',
      'core_gym',
      'core_schedule',
      'core_study',
      'notes',
      'checklist',
      'tracker',
      'collection'
    )
  ),
  ai_description text not null default '',
  is_system boolean not null default false,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- 2. Capture Batches (Fail-Safe Inbox & AI Preview Staging)
create table if not exists public.capture_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('web', 'share_sheet', 'telegram')),
  raw_text text not null default '',
  raw_media jsonb not null default '[]'::jsonb,
  ai_preview_json jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'committed', 'discarded', 'failed')),
  error_message text,
  telegram_chat_id text,
  telegram_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Unified Entries Table
create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  batch_id uuid references public.capture_batches(id) on delete set null,
  title text not null,
  content_md text not null default '',
  ai_summary text,
  metadata jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Media Attachments (Original Photos, Receipts, Whiteboards, Voice Notes)
create table if not exists public.entry_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references public.entries(id) on delete cascade,
  storage_path text not null,
  media_type text not null check (media_type in ('image', 'audio', 'file')),
  mime_type text not null,
  file_name text,
  extracted_text text,
  created_at timestamptz not null default now()
);

-- 5. Finance Wallets & Transactions
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  wallet_type text not null default 'ewallet' check (wallet_type in ('cash', 'bank', 'ewallet', 'other')),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.finance_entries (
  entry_id uuid primary key references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tx_type text not null check (tx_type in ('expense', 'income')),
  amount_idr bigint not null check (amount_idr >= 0),
  wallet_id uuid references public.wallets(id) on delete set null,
  wallet_name text not null default 'Cash',
  sub_category text not null default 'Lainnya',
  merchant text not null default ''
);

-- 6. Gym Sessions & Exercises (with Auto PR Tracking)
create table if not exists public.gym_sessions (
  entry_id uuid primary key references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  split_name text not null default 'Workout',
  total_volume numeric not null default 0
);

create table if not exists public.gym_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references public.gym_sessions(entry_id) on delete cascade,
  exercise_name text not null,
  normalized_name text not null,
  sets int not null default 1,
  reps int not null default 1,
  weight_kg numeric not null default 0,
  estimated_1rm numeric not null default 0,
  is_pr boolean not null default false,
  notes text not null default '',
  sort_order int not null default 0
);

-- 7. Schedule (Recurring Weekly Classes + One-time Events + Deadlines)
create table if not exists public.schedule_items (
  entry_id uuid primary key references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_kind text not null check (schedule_kind in ('recurring_class', 'one_time_event', 'deadline')),
  day_of_week int check (day_of_week >= 0 and day_of_week <= 6), -- 0=Minggu, 1=Senin .. 6=Sabtu
  start_time text, -- "08:00"
  end_time text,   -- "10:00"
  due_at timestamptz,
  location text not null default '',
  instructor text not null default '',
  is_completed boolean not null default false
);

-- 8. Zero-Knowledge Password Vault (Strictly Isolated from AI / Search / Telegram)
create table if not exists public.vault_config (
  user_id uuid primary key references auth.users(id) on delete cascade,
  salt text not null,
  pin_verifier_hash text not null,
  recovery_wrapped_key text not null,
  recovery_iv text not null,
  recovery_salt text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  iv text not null,
  ciphertext text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================
-- INDEXES FOR FAST QUERIES & GLOBAL SEARCH
-- ============================================================
create index if not exists idx_entries_user_cat_date on public.entries (user_id, category_id, occurred_at desc);
create index if not exists idx_entries_user_date on public.entries (user_id, occurred_at desc);
create index if not exists idx_batches_user_status on public.capture_batches (user_id, status, created_at desc);
create index if not exists idx_finance_user_type on public.finance_entries (user_id, tx_type);
create index if not exists idx_gym_exercises_norm on public.gym_exercises (user_id, normalized_name, weight_kg desc);
create index if not exists idx_schedule_user_kind on public.schedule_items (user_id, schedule_kind, day_of_week);
create index if not exists idx_media_entry on public.entry_media (entry_id);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) — STRICT OWNER ISOLATION
-- ============================================================
alter table public.categories enable row level security;
alter table public.capture_batches enable row level security;
alter table public.entries enable row level security;
alter table public.entry_media enable row level security;
alter table public.wallets enable row level security;
alter table public.finance_entries enable row level security;
alter table public.gym_sessions enable row level security;
alter table public.gym_exercises enable row level security;
alter table public.schedule_items enable row level security;
alter table public.vault_config enable row level security;
alter table public.vault_items enable row level security;

create policy "owner_all_categories" on public.categories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_capture_batches" on public.capture_batches for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_entries" on public.entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_entry_media" on public.entry_media for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_wallets" on public.wallets for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_finance_entries" on public.finance_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_gym_sessions" on public.gym_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_gym_exercises" on public.gym_exercises for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_schedule_items" on public.schedule_items for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_vault_config" on public.vault_config for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all_vault_items" on public.vault_items for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================
-- PRIVATE STORAGE BUCKET FOR MEDIA (PHOTOS, RECEIPTS, AUDIO)
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catatin-media',
  'catatin-media',
  false,
  26214400, -- 25MB max per file
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif',
    'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/x-m4a',
    'application/pdf'
  ]
)
on conflict (id) do nothing;

create policy "owner_upload_catatin_media"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'catatin-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "owner_read_catatin_media"
on storage.objects for select to authenticated
using (
  bucket_id = 'catatin-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "owner_delete_catatin_media"
on storage.objects for delete to authenticated
using (
  bucket_id = 'catatin-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);
