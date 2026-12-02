# Supabase setup

This project is a static Vite site with browser-side Supabase Auth and Row Level Security. The Next.js SSR helpers in the Supabase quickstart do not apply here.

## 1. Configure the public client

Run `npm install`. The local `.env.local` contains the project URL and publishable key and is ignored by Git. Add these variables to Vercel for Production, Preview, and Development:

```text
NEXT_PUBLIC_SUPABASE_URL=https://sinfmmjxhvgtfvkdtcwe.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

The publishable key is intended for browser use. Never expose a Supabase secret key in the browser or commit it.

## 2. Create the database

Run [`supabase/schema.sql`](supabase/schema.sql) in Supabase SQL Editor. It creates the response table, participant-only Row Level Security policies, timestamps, and rate limiting for admin code attempts.

In **Authentication > Sign In / Providers**, enable anonymous sign-ins. Participants use an anonymous Supabase Auth identity; RLS restricts browser access to their own responses. The quiz uses an automatically generated Scout ID, saves inserted text while typing (deletions are omitted), and stores the final answer on submission. The landing page discloses this collection. Submitted answers are immutable.

## 3. Configure the code-only admin page

The `/admin.html` page accepts the access code `1922`. The server checks the code and issues a short-lived, HTTP-only session cookie. The page then polls the protected responses endpoint every 2.5 seconds.

Set these server-only variables in Vercel Project Settings > Environment Variables for each environment:

```text
ADMIN_PASSKEY=1922
ADMIN_SESSION_SECRET=<random secret with at least 32 bytes of entropy>
SUPABASE_SECRET_KEY=sb_secret_...
```

Get the Supabase secret key from the project's API keys settings and add it directly to Vercel. Do not put it in browser code, `.env.example`, Git, or chat. The Vercel API functions use this key to read all responses and enforce login rate limits; browser sessions remain restricted to their own rows by RLS.

## 4. Run and deploy

```sh
npm run dev
npm run build
```

Push to GitHub; Vercel builds the Vite site and deploys the `/api` functions. Redeploy after changing Vercel environment variables.
