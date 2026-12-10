# Uni Play — Deployment & Free-Tier Guide

## 1. Free-Tier Limits & What to Expect (Important)

Uni Play uses free services (`Supabase Free`, `GitHub Free`, `Vercel Hobby`, and optional `Brevo` free SMTP). Free tiers are **not unlimited**:

- **Supabase Free Tier:**
  - **500 MB** PostgreSQL database & **1 GB** file storage (`avatars`, `chat-images`, `social-post-images`). Images are automatically compressed client-side to WebP and capped at 2–3 MB to save space.
  - **Project Pausing:** Supabase Free projects automatically pause after **7 days of zero database activity**. You can unpause anytime from the Supabase Dashboard.
  - **Email Delivery:** Supabase's default built-in SMTP is heavily rate-limited (~2–4 emails/hour) and locks template editing. Connect a free custom SMTP (such as **Brevo** — 300 emails/day free) in **Authentication → SMTP Settings** and include `{{ .Token }}` in **Confirm signup**.
- **Vercel Hobby Tier:**
  - Free static hosting for non-commercial / personal learning projects, automatic GitHub deploys, and HTTPS.
  - `vercel.json` is included so React Router routes (`/games`, `/auth`, `/dashboard`, etc.) work on page refresh.

---

## 2. Security Checklist Before Deploying

1. **Never** commit `.env` (`.gitignore` excludes it automatically).
2. **Never** put `SUPABASE_SERVICE_ROLE_KEY` or `sb_secret_...` in `.env` or frontend code. Only use `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Ensure all SQL migrations in `supabase/migrations/` (Stages 2–10) have been executed in order in your Supabase project.
4. Keep **Confirm email** enabled in **Supabase → Authentication → Sign In / Providers**.

---

## 3. Deploy to GitHub + Vercel (Step by Step)

1. Push the `uni-play/` folder to your GitHub repository.
2. Open [vercel.com](https://vercel.com), sign in with GitHub, and click **Add New → Project**.
3. Select your repository.
4. If `uni-play` is inside a subfolder in your repo, set **Root Directory** to `uni-play`.
5. Keep **Framework Preset** as `Vite`, **Build Command** as `npm run build`, and **Output Directory** as `dist`.
6. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase public anon/publishable key
7. Click **Deploy**.
8. Copy your live Vercel URL (e.g. `https://uni-play.vercel.app`) and add it in **Supabase → Authentication → URL Configuration → Site URL** and **Redirect URLs** (`https://uni-play.vercel.app/auth/reset-password`).
