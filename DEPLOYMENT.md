# Deployment

The app has three parts. Vercel hosts the frontend; the backend needs a
persistent Python host (Render), and the database/storage use Supabase.

| Part | Host | Notes |
|------|------|-------|
| Frontend (`frontend/`) | **Vercel** | Next.js 15 |
| Backend (`backend/`) | **Render** (free) | FastAPI; blueprint in `render.yaml` |
| Database | **Supabase Postgres** (free) | SQLite is dev-only |
| Document storage | **Supabase Storage** (free) | Render disk is ephemeral |

---

## 1. Supabase (database + storage)

1. Create a project at https://supabase.com.
2. **Settings → Database → Connection string (URI)**. Build the app URL:
   `postgresql+asyncpg://postgres:<password>@<host>:5432/postgres`
3. **Settings → API**: copy the **Project URL** and the **service_role** key.
4. **Storage → New bucket** named `hrm-documents` (public).

## 2. Backend on Render (uses `render.yaml`)

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → select the repo. It reads `render.yaml`.
3. Provide the secret env values when prompted:
   - `DATABASE_URL` = the `postgresql+asyncpg://…` string from step 1.2
   - `FRONTEND_URL` = your Vercel URL (set after step 3; you can update later)
   - `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` = your first admin login
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (bucket defaults to `hrm-documents`)
4. Deploy. Confirm `https://<service>.onrender.com/health` returns `healthy`.

> Manual alternative (no blueprint): New → Web Service, Root Directory `backend`,
> Build `pip install -r requirements.txt`,
> Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, then add the env vars.

## 3. Frontend on Vercel

1. Vercel → **Add New → Project** → import the repo.
2. **Root Directory: `frontend`** (the app lives in a subfolder — this is required).
3. Framework auto-detects as Next.js; `frontend/vercel.json` confirms the settings.
4. Add env var:
   - `NEXT_PUBLIC_API_URL = https://<service>.onrender.com/api/v1`
5. Deploy → note the URL, e.g. `https://your-app.vercel.app`.

## 4. Connect them

1. In Render, set `FRONTEND_URL` to the exact Vercel URL and **redeploy** the
   backend (the API only allows that origin — this is CORS).
2. Open the Vercel site, sign in with the admin credentials, and configure SMTP
   under **Templates → Letterhead** (or Settings) to send real email.

---

## Notes

- **Render free tier sleeps** after ~15 min idle; the first request wakes it in
  ~30–50s. The UI shows a "Reconnecting…" banner and recovers automatically.
- **Generate a fresh `APP_SECRET_KEY`** in production (the blueprint does this
  automatically). Changing it invalidates existing login sessions.
- **Storage:** without `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, generated
  documents write to Render's temporary disk and are lost on redeploy.
- **Local dev** still works with zero config (SQLite + local storage) — these
  hosts/env vars only apply to production.
- "Everything on Vercel" isn't possible for this stack (serverless can't run the
  FastAPI server or keep SQLite). Railway or Render can host both parts together
  if you prefer a single platform.
