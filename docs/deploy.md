# Deploying

## First deploy

1. `npx wrangler login`
2. Create the database and file storage, and paste each printed id into `wrangler.jsonc`:
   - `npx wrangler d1 create duckboard` (the `database_id`)
   - `npx wrangler kv namespace create FILES` (the `FILES` id, used for SOW uploads up to 10 MB)
3. `npx wrangler d1 migrations apply duckboard --remote`
4. `npm run deploy`. The app is at `duckboard.<your-subdomain>.workers.dev` and returns errors until Access is set up.
5. In the Cloudflare dashboard, open Workers & Pages → duckboard → Security → Enable access. Pick All traffic, and add an Email domain policy for your school's domain (such as `uoregon.edu`), so only people with that address can sign in. Sign-in emails a one-time code. Zero Trust's Free plan covers up to 50 users.
6. Open the app's address. The sign-in page is at `<team>.cloudflareaccess.com`, and the `kid=` value in its address is the app's AUD tag (also under Zero Trust → Access controls → Applications).
7. In `wrangler.jsonc`, set `ACCESS_TEAM` (the `<team>`) and `ACCESS_AUD`, then run `npm run deploy` again.
   To use your own domain instead of `workers.dev`, put the domain on Cloudflare, add it under `routes` in `wrangler.jsonc` with `"custom_domain": true`, add it as a destination of the duckboard app in Zero Trust → Access controls → Applications, then set `"workers_dev": false` and deploy.
8. Make yourself the first exec, then open the app and enter your name:

   ```sh
   npx wrangler d1 execute duckboard --remote --command "INSERT INTO users (email) VALUES ('you@example.com'); INSERT INTO space_members (space_id, user_id, role) SELECT s.id, u.id, 'exec' FROM users u, spaces s WHERE u.email = 'you@example.com'"
   ```

   Add everyone else by email on Invite people.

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
4. `npm run deploy`. Everyone connects their account from Profile, and leads add repos in Board settings.

## Notification emails (optional)

Without this, notifications only show in the app. With it, each one is also emailed, and anyone can turn emails off on their Notifications page. Resend's free plan covers 3,000 emails a month, 100 a day, on one domain.

1. Make a Resend account at resend.com.
2. In Resend → Domains, add a domain the club controls (a subdomain such as `mail.your-domain.org` keeps it apart from other mail), then add the DNS records Resend shows at that domain's DNS host. Wait until Resend marks it Verified. Until then Resend only delivers to the account owner's own address.
3. In Resend → API Keys, create a key with Sending access, then run `npx wrangler secret put RESEND_API_KEY` and paste it.
4. In `wrangler.jsonc`, set `EMAIL_FROM` to a sender on that domain, such as `"duckboard <notify@mail.your-domain.org>"`.
5. `npx wrangler d1 migrations apply duckboard --remote`, then `npm run deploy`.

## Weekly log: AI and email-in

Splitting notes into items, transcribing recordings and reading photos use Workers AI, which needs no setup: the free plan gives 10,000 neurons a day, roughly 250 typed splits, 65 two-minute recordings or 120 photos. When the day's allowance runs out, typed notes still split with a simpler built-in rule; recordings and photos show an error until the next day. Leave `AI_MOCK` unset in production.

Email-in (optional) lets people email their week to an address such as `week@your-domain.org`:

1. Add a domain the club controls to Cloudflare (Add a site, Free plan, switch the nameservers at the registrar). A `workers.dev` address can't receive mail.
2. Email → Email Routing → Enable, and accept the records it adds. If the domain already receives mail elsewhere, such as Google Workspace, this replaces its MX records, so add a subdomain instead under Email Routing → Settings → Subdomains (for example `in.your-domain.org`).
3. Deploy once (below), so the Worker can be picked as a destination.
4. Email Routing → Routing rules → Custom addresses: create `week`, action "Send to a Worker", destination `duckboard`. Leave the catch-all off.
5. In `wrangler.jsonc`, set `WEEK_EMAIL` to that address, then `npm run deploy`. The weekly log shows the address once it's set.
6. Test with real mail while running `npx wrangler tail duckboard`. Only mail that passes DMARC, or DKIM for the sender's domain, and comes from the exact address of someone who has signed in and entered their name is accepted; anything else bounces with the reason. Forwarded mail and mailing lists are rejected. Putting a club's name in the subject, such as QuackHacks, files it under that club; otherwise it goes to the person's first club.

## Updating

Back up and migrate before deploying, so the new code never runs against the old schema. Migrations can't be undone.

```sh
npx wrangler d1 export duckboard --remote --output backup.sql
npx wrangler d1 migrations apply duckboard --remote
npm run deploy
```

Schema changes go in a new `migrations/000N_*.sql` file. Never edit one that has already run.
