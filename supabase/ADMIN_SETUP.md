# Uni Play — Admin Setup Instructions (Stage 4)

## 1. Run the Stage 4 SQL Migration

1. Open your **Supabase Dashboard → SQL Editor → New Query**.
2. Paste and run `supabase/migrations/20261209000003_stage4_admin_moderation.sql`.

## 2. Create Your First Super Admin

For security, normal users can **never** promote themselves from the website.
To make your own registered account the first **Super Admin**:

1. Register and verify your account normally on `/auth`.
2. Open **Supabase Dashboard → SQL Editor → New Query**.
3. Run this query (replace `your_username` with your real username):

```sql
BEGIN;
SET LOCAL app.admin_override = 'true';
UPDATE public.profiles
SET role = 'super_admin'
WHERE username = 'your_username';
COMMIT;
```

4. Refresh Uni Play and open `/admin`.

## 3. Optional: Deploy Password Recovery Edge Function

Administrators can send password recovery emails to users **without ever seeing their email address, password, or recovery token**. To enable the **Send Password Recovery Email** button in `/admin`:

```bash
supabase login
supabase link --project-ref your-project-id
supabase functions deploy admin-password-recovery
```

Supabase automatically injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` into Edge Functions on the server—never place `service_role` keys in your frontend `.env`.
