# duckboard

Internal Kanban/task tracker for the AI Student Association at UO, QuackHacks, and the internal tech team's client projects.

How it works:

1. **Onboarding.** An exec shares the onboarding link (on `/exec`). People open it, sign in, and enter their name. From then on they're in every picker.
2. **Exec assigns a project** to a project lead: name, scope of work, first deliverables (each becomes a card). The lead is notified.
3. **Lead builds it as a draft** that only they and execs can see: picks the team, creates sprints, and assigns cards.
4. **Lead publishes.** The team is notified and the board appears for them.

Views: **Exec** (`/exec`) sees every project and person with KPIs. **Leading** (`/lead`) shows the projects you lead, current and past. **Boards** (`/`) shows your boards and open cards.

Stack: Next.js on Cloudflare Workers ([OpenNext](https://opennext.js.org/cloudflare)), D1 (SQLite), Cloudflare Access for login. Everything fits Cloudflare's free tier.

## Local dev

```sh
npm install
cp .dev.vars.example .dev.vars        # set DEV_USER_EMAIL to sign in as that user
npx wrangler d1 migrations apply duckboard --local
npx wrangler d1 execute duckboard --local --command "INSERT INTO users (email, is_exec) VALUES ('you@uoregon.edu', 1)"
npm run dev   # open localhost:3000, enter your name
```

## Deploy (one-time setup)

1. `npx wrangler login`
2. `npx wrangler d1 create duckboard`, then paste the printed `database_id` into `wrangler.jsonc`.
   `npx wrangler kv namespace create FILES`, then paste the printed `id` into the `FILES` entry in `wrangler.jsonc` (SOW uploads, 10 MB max each).
3. `npx wrangler d1 migrations apply duckboard --remote`
4. `npm run deploy`. The app is now at `duckboard.<your-subdomain>.workers.dev`. It returns errors until Access is set up.
5. Cloudflare dashboard → Workers → duckboard → Settings → Domains & Routes → workers.dev → **Enable Cloudflare Access**. If asked, set up Zero Trust on the Free plan (up to 50 users).
6. Zero Trust → Access → Applications → the duckboard app:
   - **Policy:** Allow, Include → Everyone. Access only verifies the email; the app itself only lets people in through the onboarding link.
   - **Login methods:** One-time PIN works with any email out of the box. Google login is optional: add Google under Settings → Authentication. It needs an OAuth client from Google Cloud.
   - Copy the **Application Audience (AUD) tag**.
7. In `wrangler.jsonc`, set `ACCESS_TEAM` (the `<team>` in `<team>.cloudflareaccess.com`) and `ACCESS_AUD`. Run `npm run deploy` again.
8. Make yourself the first exec, then open the app and enter your name:
   `npx wrangler d1 execute duckboard --remote --command "INSERT INTO users (email, is_exec) VALUES ('you@uoregon.edu', 1)"`
   After that, share the onboarding link from `/exec`, and promote other execs there.

Schema changes: add `migrations/000N_*.sql`, then run `npx wrangler d1 migrations apply duckboard --remote`.
