-- CampusVault — Complete PostgreSQL / Supabase Schema, Indexes, RLS Policies & Private Storage Setup
-- Run in Supabase SQL Editor for production deployment on Vercel + Supabase.

create extension if not exists "pgcrypto";

-- 1. Roles
create table if not exists public.roles (
  id smallserial primary key,
  code text not null unique check (code in ('student', 'media_admin', 'master_admin')),
  label text not null,
  created_at timestamptz not null default now()
);

insert into public.roles (code, label)
values
  ('student', 'Student (Read-Only)'),
  ('media_admin', 'Media Administrator'),
  ('master_admin', 'Master Administrator')
on conflict (code) do nothing;

-- 2. Profiles (Administrators)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text not null,
  role_code text not null references public.roles(code),
  password_hash text not null,
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  last_login_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role_code on public.profiles(role_code);
create index if not exists idx_profiles_active on public.profiles(is_active);

-- 3. Collections
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  cover_media_id uuid,
  cover_storage_path text,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_collections_sort on public.collections(sort_order asc, created_at asc);

-- 4. Media
create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  media_type text not null check (media_type in ('photo', 'video', 'youtube', 'external_image', 'external_video')),
  storage_path text,
  external_url text,
  thumbnail_path text,
  mime_type text,
  file_size_bytes bigint,
  collection_id uuid not null references public.collections(id) on delete restrict,
  uploaded_by uuid references public.profiles(id) on delete set null,
  event_date date not null default current_date,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_media_collection on public.media(collection_id);
create index if not exists idx_media_featured on public.media(is_featured) where is_featured = true;
create index if not exists idx_media_created on public.media(created_at desc);
create index if not exists idx_media_event_date on public.media(event_date desc);

-- 5. Website Settings (Singleton row)
create table if not exists public.website_settings (
  id smallint primary key default 1 check (id = 1),
  section_name text not null default 'Section A · Class of 2026',
  archive_start_year integer not null default 2022,
  password_protection_enabled boolean not null default true,
  entry_password_hash text,
  entry_password_version integer not null default 1,
  student_session_hours integer not null default 24,
  admin_session_hours integer not null default 8,
  max_login_attempts integer not null default 5,
  lockout_minutes integer not null default 15,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 6. Access Sessions
create table if not exists public.access_sessions (
  id uuid primary key default gen_random_uuid(),
  session_token_hash text not null unique,
  session_type text not null check (session_type in ('student', 'media_admin', 'master_admin')),
  profile_id uuid references public.profiles(id) on delete cascade,
  entry_password_version integer,
  ip_address text,
  user_agent text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_sessions_token on public.access_sessions(session_token_hash);
create index if not exists idx_sessions_expires on public.access_sessions(expires_at);

-- 7. Activity Logs (Immutable Audit Trail)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_username text not null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text,
  details text not null default '',
  ip_address text,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_created on public.activity_logs(created_at desc);

-- Enable Row Level Security on EVERY sensitive table
alter table public.roles enable row level security;
alter table public.profiles enable row level security;
alter table public.collections enable row level security;
alter table public.media enable row level security;
alter table public.website_settings enable row level security;
alter table public.access_sessions enable row level security;
alter table public.activity_logs enable row level security;

-- Strict Zero-Trust Default Policies (All privileged operations occur via server-side service role)
-- Students never receive direct write access or direct table access to profiles, website_settings, or access_sessions.
create policy "deny_anon_all_profiles" on public.profiles for all using (false);
create policy "deny_anon_all_settings" on public.website_settings for all using (false);
create policy "deny_anon_all_sessions" on public.access_sessions for all using (false);
create policy "deny_anon_all_logs" on public.activity_logs for all using (false);

-- Private Storage Bucket (Never public; accessed exclusively through short-lived signed URLs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campusvault-private',
  'campusvault-private',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do nothing;
