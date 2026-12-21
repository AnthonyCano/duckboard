@AGENTS.md

## Design skills: run them every time

On every task in this repo (building, fixing, reviewing or planning UI), load and apply these skills with the Skill tool before you start, and say in your report how each one was used:

- `design-taste-frontend`
- `web-design-guidelines`
- `unslop`
- `image-to-code` (needs an image generation tool; if none is available, say so)
- `playwright-cli` (screenshot and click through every screen you change)
- `dataviz` for any chart, KPI tile or dashboard

UI rules the team has set: Trello-inspired, light theme, no emojis, no hint text, "Don't Make Me Think".

## Development notes

Local setup:

```sh
npm install
cp .dev.vars.example .dev.vars   # set DEV_USER_EMAIL to your email
npx wrangler d1 migrations apply duckboard --local
npx wrangler d1 execute duckboard --local --command "INSERT INTO users (email) VALUES ('you@example.com'); INSERT INTO space_members (space_id, user_id, role) SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.email = 'you@example.com'"
npm run dev                      # open localhost:3000 and enter your name
```

- Not deployed yet: `wrangler.jsonc` still has placeholder D1 and KV ids, so `--remote` commands fail. Migrations only run locally.
- To act as another user locally, set a `dev_as` cookie on localhost to their email (read only when `NODE_ENV=development`). With playwright-cli: `cookie-set dev_as <email> --domain=localhost`.
- The GitHub UI only shows when `GITHUB_CLIENT_ID` is set. Put it in `.dev.vars` to see it locally.
- Test the webhook by POSTing to `localhost:3000/api/github/webhook` with an `X-GitHub-Event` header and `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the body with GITHUB_WEBHOOK_SECRET>`.
- Restart `npm run dev` after changing `.dev.vars`.
- Keep the README to what the app does and who can do what. No local setup, dev tips or status notes there; those go here.
- Exec seats, their North Stars and starter KPIs live in `lib/seats.ts`. Every KPI reads higher-is-better. `count` and `dollars` sum the weekly rows in `exec_kpi_counts`; `level` and `percent` use the latest row this term.
- Emails only send when `RESEND_API_KEY` and `EMAIL_FROM` are both set (`.dev.vars` overrides `wrangler.jsonc` locally). They go out through `after()`, so a failed send only logs `Resend <status>` in the dev server output.
