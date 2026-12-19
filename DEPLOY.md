# Deploying TITLEMATRIX.AI

One rule: **test on your PC against the dev database; push to `main` to go live.**
A push to `main` updates both the live site (Vercel) and the production database (GitHub Action).

| | Development | Production |
|---|---|---|
| Runs | `npm run dev` → http://localhost:3000 | Vercel → https://www.titlematrixai.in |
| Settings | `.env.local` (never committed) | Vercel → Settings → Environment Variables → Production |
| Database | Supabase **dev** project | Supabase **prod** project (`jfdngswigbvyarnakpnp`) |
| Database changes | you run them (below) | GitHub Action `prod-db-migrations` on push |

## Settings each environment needs

```
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key>
SUPABASE_SERVICE_ROLE_KEY=<secret key>          # server only — never in code or chat
ANTHROPIC_API_KEY=<key>
```
There is no fallback in code: if a Supabase value is missing, the app fails with
"URL and API key are required" instead of quietly using the wrong database.

## Everyday flow

1. Change code, run `npm run dev`, test at http://localhost:3000 (dev database).
2. Need a database change? Add a **new** file — never edit one that already ran:
   ```
   supabase/migrations/<YYYYMMDDHHMMSS>_<what_it_does>.sql
   ```
   Apply it to the dev database and test:
   ```
   npx supabase@3.7.0 login                                   # once per PC
   npx supabase@3.7.0 db push --remote=<dev-project-ref> --yes
   ```
3. Commit and push to `main`:
   - Vercel builds and deploys the site (watch: Vercel → Deployments).
   - GitHub runs **Prod database migrations** when the push contains new migration files
     (watch: GitHub → Actions). Each file runs exactly once.
4. After a big change, generate one report on the live site and check Vercel → Logs.
   (Vercel has a 300-second limit per request and less memory than your PC.)

## Rules for database changes

- **Only add** in a push: new tables, columns (nullable or with a default), functions, policies.
  The site deploy and the migration run at the same time, so the old site must keep working
  against the new database for a minute. Drop or rename old things in a **later** push, once no
  deployed code uses them.
- Turn RLS on for every new table and write its policies in the same file.
- Never put real data, emails or keys in a migration file — the files are code.
- Admins are data, so add them per project in the SQL Editor, not in a migration:
  `insert into public.app_admins (email) values ('name@gmail.com');`

## Undo

- **Bad code:** Vercel → Deployments → the previous good deployment → **Instant Rollback**.
- **Bad migration:** there is no automatic undo. Write a new migration that fixes it and push.

## One-time setup (already done / to do)

- [ ] GitHub repo set to **Private** (Settings → General → Danger Zone).
- [ ] Vercel Production variables set to the prod project (list above).
- [ ] GitHub Actions secrets: `SUPABASE_ACCESS_TOKEN` (supabase.com/dashboard/account/tokens),
      `SUPABASE_PROD_PROJECT_ID` = `jfdngswigbvyarnakpnp`; optional `SUPABASE_DB_PASSWORD`.
- [ ] Dev Supabase project created; both migration files applied; its keys in `.env.local`.
- [ ] Google sign-in enabled in both projects; both callback URLs in the Google OAuth client.
- [ ] Admin emails inserted in both projects.
