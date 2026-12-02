# Supabase setup

This project is a static Vite site, not a Next.js app. It uses `@supabase/supabase-js` directly in the browser, with Supabase Auth and Row Level Security. The SSR cookie helpers from the Next.js example are not needed here.

## 1. Install and configure

```sh
npm install
```

The local `.env.local` already contains the Supabase project URL and publishable key you supplied. It is ignored by Git. For Vercel, add these variables under **Project Settings → Environment Variables** for Production, Preview, and Development:

```text
NEXT_PUBLIC_SUPABASE_URL=https://sinfmmjxhvgtfvkdtcwe.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
```

The publishable key is designed for client use. Never add a `service_role` or secret key to this site.

## 2. Create the database and access policies

In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). It creates the response table, admin membership table, timestamp trigger, Row Level Security policies, and Realtime publication entry.

In **Authentication → Sign In / Providers**, enable anonymous sign-ins. Participants receive an anonymous Supabase Auth identity; RLS limits them to their own responses. The site asks for a username and consent before capturing inserted text. It saves drafts while typing and makes submitted answers immutable.

## 3. Create the admin account

1. Create an admin user in **Authentication → Users** with an email and password.
2. Copy that user's UUID.
3. In the SQL Editor, add that account to the admin allowlist:

```sql
insert into public.response_admins (user_id)
values ('PASTE-ADMIN-AUTH-USER-UUID-HERE');
```

The admin page at `/admin.html` uses Supabase email/password sign-in. Only allowlisted accounts can query all responses or receive their Realtime updates. Do not rely on a hidden URL or a passkey stored in frontend code for admin security.

## 4. Run and deploy

```sh
npm run dev
npm run build
```

Push the source to GitHub; Vercel builds the Vite site. Redeploy after changing Vercel environment variables.
