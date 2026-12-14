# duckboard

Internal Kanban/task tracker for the AI Student Association at UO, QuackHacks, and the internal tech team's client projects.

How it works:

1. **Two spaces, one login.** AI Tech Team and QuackHacks. Each person is a member or an exec in either, both, or one of them. The switcher at the top of the sidebar picks the space.
2. **Invite links.** On `/exec`, an exec makes a link with the space(s) and role already chosen. People open it, sign in, and enter their name.
3. **Exec assigns a project** to a lead for a term (Fall, Winter, Spring): name, scope of work, first deliverables (each becomes a card). The exec picks the team.
4. **Lead builds it as a draft**: sprints, cards, due dates and times. Then **publishes** it to the team.
5. **After publishing,** moving a due date needs a written reason. On-time counts against the original date. Every card keeps comments and a history of changes.
6. **Close project** when the term ends: the board turns read-only and its numbers are final. **Start next term** copies it forward, linked to the old one.
7. **Reviews (Tech Team).** When a project closes, each member rates their teammates and lead on `/reviews`. Leads see reviews of their team; only execs see reviews of leads.
8. **GitHub.** Leads link the project's repos. A PR whose title or branch names a card (`DB-12`) shows on that card. For repos the app can't see, paste the PR link on the card.

Views: **My stats** (`/people/<id>`) shows on-time rate, cards, reviews and GitHub activity; leads see their teammates', execs see everyone in their space. **Exec** (`/exec`) has people, projects and invite links. **Leading** (`/lead`) shows the projects you lead, current and past. **Boards** (`/`) shows your boards and open cards.

Stack: Next.js on Cloudflare Workers ([OpenNext](https://opennext.js.org/cloudflare)), D1 (SQLite), Cloudflare Access for login. Everything fits Cloudflare's free tier.

## Local dev

```sh
npm install
cp .dev.vars.example .dev.vars        # set DEV_USER_EMAIL to sign in as that user
npx wrangler d1 migrations apply duckboard --local
npx wrangler d1 execute duckboard --local --command "INSERT INTO users (email) VALUES ('you@uoregon.edu'); INSERT INTO space_members (space_id, user_id, role) SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.email = 'you@uoregon.edu'"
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
   - **Policy:** Allow, Include → Everyone. Access only verifies the email; the app itself only lets people in through an invite link.
   - **Login methods:** One-time PIN works with any email out of the box. Google login is optional: add Google under Settings → Authentication. It needs an OAuth client from Google Cloud.
   - Copy the **Application Audience (AUD) tag**.
7. In `wrangler.jsonc`, set `ACCESS_TEAM` (the `<team>` in `<team>.cloudflareaccess.com`) and `ACCESS_AUD`. Run `npm run deploy` again.
8. Make yourself the first exec, then open the app and enter your name:
   `npx wrangler d1 execute duckboard --remote --command "INSERT INTO users (email) VALUES ('you@uoregon.edu'); INSERT INTO space_members (space_id, user_id, role) SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.email = 'you@uoregon.edu'"`
   After that, make invite links on `/exec`, and promote other execs there.

## GitHub (optional)

Skip this and the GitHub parts stay hidden. People can still paste PR links on cards.

1. GitHub → Settings → Developer settings → **New GitHub App** (under the QuackHacks org if you want it owned there).
   - **Callback URL:** `https://duckboard.<your-subdomain>.workers.dev/api/github/callback`
   - **Webhook URL:** `https://duckboard.<your-subdomain>.workers.dev/api/github/webhook`, with a random **webhook secret**.
   - **Repository permissions:** Contents, Pull requests and Metadata, all read-only.
   - **Subscribe to events:** Push, Pull request, Pull request review.
   - **Where can it be installed:** Any account, so members and clients can install it on their own repos.
2. In `wrangler.jsonc`, set `GITHUB_APP_SLUG` (from the app's URL) and `GITHUB_CLIENT_ID`. Generate a client secret, then:
   `npx wrangler secret put GITHUB_CLIENT_SECRET` and `npx wrangler secret put GITHUB_WEBHOOK_SECRET`
3. Let GitHub reach the webhook past Access: Zero Trust → Access → Applications → **Add an application** → Self-hosted, domain `duckboard.<your-subdomain>.workers.dev`, path `api/github/webhook`, policy action **Bypass**, Include → Everyone. The webhook checks GitHub's signature itself.
4. `npm run deploy`. Each person clicks **Connect GitHub** on My stats. Leads add repos in Board settings and install the app on them from there.

Schema changes: add `migrations/000N_*.sql`, then run `npx wrangler d1 migrations apply duckboard --remote`.
