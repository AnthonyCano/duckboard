# Deploying

## First deploy

1. `npx wrangler login`
2. Create the database and file storage, and paste each printed id into `wrangler.jsonc`:
   - `npx wrangler d1 create duckboard` (the `database_id`)
   - `npx wrangler kv namespace create FILES` (the `FILES` id, used for SOW uploads up to 10 MB)
3. `npx wrangler d1 migrations apply duckboard --remote`
4. `npm run deploy`. The app is at `duckboard.<your-subdomain>.workers.dev` and returns errors until Access is set up.
5. In the Cloudflare dashboard, open Workers → duckboard → Settings → Domains & Routes → workers.dev and turn on Cloudflare Access. Zero Trust's Free plan covers up to 50 users.
6. In Zero Trust → Access → Applications, open the duckboard app:
   - Add an Allow policy for the people who should get in.
   - One-time PIN login works with any email. Google login is optional and needs an OAuth client from Google Cloud.
   - Copy the Application Audience (AUD) tag.
7. In `wrangler.jsonc`, set `ACCESS_TEAM` (the `<team>` in `<team>.cloudflareaccess.com`) and `ACCESS_AUD`, then run `npm run deploy` again.
8. Make yourself the first exec, then open the app and enter your name:

   ```sh
   npx wrangler d1 execute duckboard --remote --command "INSERT INTO users (email) VALUES ('you@example.com'); INSERT INTO space_members (space_id, user_id, role) SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.email = 'you@example.com'"
   ```

   Invite everyone else from `/exec`.

## GitHub App (optional)

Without it, the GitHub parts stay hidden and people can still paste pull request links on cards.

1. On GitHub, go to Settings → Developer settings → New GitHub App. Create it under the QuackHacks org if the org should own it.
   - Callback URL: `https://duckboard.<your-subdomain>.workers.dev/api/github/callback`
   - Webhook URL: `https://duckboard.<your-subdomain>.workers.dev/api/github/webhook`, with a random webhook secret
   - Repository permissions, all read-only: Contents, Pull requests, Metadata
   - Events: Push, Pull request, Pull request review
   - Installable on any account, so members and clients can add it to their own repos
2. In `wrangler.jsonc`, set `GITHUB_APP_SLUG` (from the app's URL) and `GITHUB_CLIENT_ID`. Generate a client secret, then run `npx wrangler secret put GITHUB_CLIENT_SECRET` and `npx wrangler secret put GITHUB_WEBHOOK_SECRET`.
3. GitHub has to reach the webhook without signing in. In Zero Trust → Access → Applications, add a self-hosted application for the same domain with the path `api/github/webhook` and a Bypass policy. The webhook checks GitHub's signature itself.
4. `npm run deploy`. Everyone connects their account from My stats, and leads add repos in Board settings.

## Notification emails (optional)

Without this, notifications only show in the app. With it, each one is also emailed, and anyone can turn emails off on their Notifications page. Resend's free plan covers 3,000 emails a month, 100 a day, on one domain.

1. Make a Resend account at resend.com.
2. In Resend → Domains, add a domain the club controls (a subdomain such as `mail.your-domain.org` keeps it apart from other mail), then add the DNS records Resend shows at that domain's DNS host. Wait until Resend marks it Verified. Until then Resend only delivers to the account owner's own address.
3. In Resend → API Keys, create a key with Sending access, then run `npx wrangler secret put RESEND_API_KEY` and paste it.
4. In `wrangler.jsonc`, set `EMAIL_FROM` to a sender on that domain, such as `"duckboard <notify@mail.your-domain.org>"`.
5. `npx wrangler d1 migrations apply duckboard --remote`, then `npm run deploy`.

## Updating

Back up and migrate before deploying, so the new code never runs against the old schema. Migrations can't be undone.

```sh
npx wrangler d1 export duckboard --remote --output backup.sql
npx wrangler d1 migrations apply duckboard --remote
npm run deploy
```

Schema changes go in a new `migrations/000N_*.sql` file. Never edit one that has already run.
