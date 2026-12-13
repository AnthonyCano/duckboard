# duckboard

Internal Kanban/task tracker for the AI Student Association at UO, QuackHacks, and the internal tech team's client projects.

- **Exec** (`/exec`): every project and person, with KPIs: open, done, done in the last 7 days, overdue.
- **Project lead** (`/lead`): projects you lead, current and archived, with who's doing what.
- **Member** (`/`): your open tasks, plus boards for the active projects you're on.

Stack: Next.js on Cloudflare Workers ([OpenNext](https://opennext.js.org/cloudflare)), D1 (SQLite), Cloudflare Access for login. Everything fits Cloudflare's free tier.

## Local dev

```sh
npm install
cp .dev.vars.example .dev.vars        # set DEV_USER_EMAIL to sign in as that user
npx wrangler d1 migrations apply duckboard --local
npm run dev
npx wrangler d1 execute duckboard --local --command "UPDATE users SET is_exec = 1 WHERE email = 'you@gmail.com'"
```

Load the page once before running the last command; that load creates your user row.

## Deploy (one-time setup)

1. `npx wrangler login`
2. `npx wrangler d1 create duckboard`, then paste the printed `database_id` into `wrangler.jsonc`.
3. `npx wrangler d1 migrations apply duckboard --remote`
4. `npm run deploy`. The app is now at `duckboard.<your-subdomain>.workers.dev`. It returns errors until Access is set up.
5. Cloudflare dashboard → Workers → duckboard → Settings → Domains & Routes → workers.dev → **Enable Cloudflare Access**. If asked, set up Zero Trust on the Free plan (up to 50 users).
6. Zero Trust → Access → Applications → the duckboard app:
   - **Policy:** Allow, Include → Emails → the team's Gmail addresses.
   - **Login methods:** One-time PIN works with any email out of the box. Google login is optional: add Google under Settings → Authentication. It needs an OAuth client from Google Cloud.
   - Copy the **Application Audience (AUD) tag**.
7. In `wrangler.jsonc`, set `ACCESS_TEAM` (the `<team>` in `<team>.cloudflareaccess.com`) and `ACCESS_AUD`. Run `npm run deploy` again.
8. Open the app once, then make yourself exec:
   `npx wrangler d1 execute duckboard --remote --command "UPDATE users SET is_exec = 1 WHERE email = 'you@gmail.com'"`
   After that, execs promote others from `/exec`.

Adding someone: add their email to the Access policy (step 6) **and** to a project, either from the project page or as lead when an exec creates a project.

Schema changes: add `migrations/000N_*.sql`, then run `npx wrangler d1 migrations apply duckboard --remote`.
