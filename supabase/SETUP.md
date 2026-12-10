# Uni Play — Supabase Setup Guide (Stage 2)

## 1. Environment File Location

Make sure your `.env` file is inside the **`uni-play`** folder:

`c:\Users\ma\school management\uni-play\.env`

```ini
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

> Do **not** place `.env` in the parent `c:\Users\ma\school management\` folder (that belongs to Eventora). Never put your `service_role` key in `.env`.

## 2. Run the SQL Migration

1. Open your Supabase project dashboard.
2. Go to **SQL Editor → New Query**.
3. Copy and paste the contents of `supabase/migrations/20261209000001_stage2_profiles_auth.sql`.
4. Click **Run**.

## 3. Enable Real 6-Digit Email OTP in Supabase Auth

1. Go to **Authentication → Sign In / Providers → Email**:
   - Enable **Email** provider.
   - Enable **Confirm email**.
2. Go to **Authentication → Email Templates**:
   - In **Confirm signup**, include `{{ .Token }}` in the email body so users receive their **6-digit verification code** (example: `Your Uni Play verification code is: {{ .Token }}`).
   - In **Reset password**, include both the link (`{{ .ConfirmationURL }}`) and/or `{{ .Token }}` so users can complete password recovery either via the 6-digit code or email link.
3. Go to **Authentication → URL Configuration**:
   - Set **Site URL** to `http://localhost:5173` (for local Vite dev) and add your Vercel URL when deployed.
   - Add `http://localhost:5173/auth/reset-password` to **Redirect URLs**.
4. Note on Free Tier Email Delivery:
   - Supabase's built-in email sender has strict free-tier rate limits (~2–4 emails/hour on default SMTP). For reliable testing or production, configure a free custom SMTP provider (e.g., Resend or Brevo free tier) under **Project Settings → Authentication → SMTP Settings**.
