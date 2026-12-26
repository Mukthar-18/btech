# CampusVault — Deployment, Initialization & Verification Guide

## 1. Architecture Overview
- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, Motion (`motion/react`), Lucide Icons.
- **Backend**: Express TypeScript server (`server.ts`) enforcing server-side authentication, `crypto.scrypt` password hashing, rate limiting, role-based access control (Student / Media Admin / Master Admin), private local file storage with short-lived HMAC-SHA256 signed URLs, and immutable audit logging.
- **Cloud Persistence & Production Database**:
  - **Firebase Firestore** (provisioned in AI Studio with hardened `firestore.rules` and `firebase-blueprint.json`) for cloud archive sync and backup.
  - **Supabase PostgreSQL + Private Storage** schema included in `supabase/schema.sql` for Vercel + Supabase production deployments.

## 2. Environment Variables
Copy `.env.example` to `.env` (or configure in Vercel / AI Studio Secrets):
- `CAMPUSVAULT_ENTRY_PASSWORD`: Optional server-side override for the shared student Website Entry Password.
- `MASTER_ADMIN_USERNAME` / `MASTER_ADMIN_PASSWORD`: Optional server-side bootstrap for the Master Admin account.
- `MEDIA_ADMIN_USERNAME` / `MEDIA_ADMIN_PASSWORD`: Optional server-side bootstrap for an initial Media Admin account.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: Required only when deploying against Supabase.

> Never commit `.env` or real secrets to GitHub.

## 3. First-Run Admin Initialization
If environment variables are not pre-configured on first boot, CampusVault renders a one-time **Initialize Vault** screen where the owner sets:
1. Shared Student Entry Password
2. Master Admin username & strong password
3. Optional initial Media Admin username & password

Once submitted, `/api/setup/initialize` atomically hashes all credentials using `scrypt` with unique random salts and permanently locks the initialization route.

## 4. Deploying to Vercel + Supabase
1. Create a Supabase project and execute `supabase/schema.sql` in the SQL Editor.
2. Verify the private bucket `campusvault-private` has `public = false`.
3. Import this repository into Vercel, configure the environment variables from `.env.example`, and deploy.
4. Change any temporary bootstrap passwords immediately in the Master Admin portal before sharing the URL.

## 5. Acceptance Test Checklist
1. Open `/` -> Entry Password screen blocks gallery access.
2. Submit wrong password -> Rejected with clean error; repeated failures trigger lockout.
3. Submit valid password -> Opens Memories Homepage directly with read-only student access.
4. Browse collections, switch grid/masonry, search, filter by type, open photo lightbox and video player.
5. Attempt `POST /api/admin/media` with a student token -> Rejected with `403 Forbidden`.
6. Sign in at `/media-admin` -> Upload photos/videos, add YouTube/external URLs, create/edit/delete collections.
7. Sign in at `/master-admin` -> Change entry password (invalidates existing student sessions), create/reset/deactivate/remove Media Admins, update Master Admin password, adjust security limits, inspect immutable Activity Logs.
8. Request `/api/media/file/:id` without a valid signed URL -> Rejected with `403 Forbidden`.
