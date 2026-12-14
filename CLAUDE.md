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

- Not deployed yet: `wrangler.jsonc` still has placeholder D1 and KV ids, so `--remote` commands fail. Migrations only run locally.
- To act as another user locally, set a `dev_as` cookie on localhost to their email (read only when `NODE_ENV=development`). With playwright-cli: `cookie-set dev_as <email> --domain=localhost`.
- The GitHub UI only shows when `GITHUB_CLIENT_ID` is set. Put it in `.dev.vars` to see it locally.
- Test the webhook by POSTing to `localhost:3000/api/github/webhook` with an `X-GitHub-Event` header and `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the body with GITHUB_WEBHOOK_SECRET>`.
- Restart `npm run dev` after changing `.dev.vars`.
- Keep the README for people using or setting up the app. Dev-only notes go here.
