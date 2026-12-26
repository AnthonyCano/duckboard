// Worker entry (wrangler.jsonc "main"): OpenNext's generated worker for the app, plus an email()
// handler for Cloudflare Email Routing. People email their week to WEEK_EMAIL (docs/deploy.md).
// .open-next/worker.js only exists after `opennextjs-cloudflare build`, so TypeScript can't always
// find it (ts-ignore, not ts-expect-error: after a build it resolves and the error goes away).
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import handler from "./.open-next/worker.js";
import { splitText } from "./lib/ai";
import { readWeekEmail } from "./lib/inbound-email";
import { insertItems } from "./lib/items";

export default {
  fetch: handler.fetch,

  async email(message, env) {
    const raw = await new Response(message.raw).arrayBuffer();
    const week = await readWeekEmail({ raw, from: message.from, to: message.to }, env, env.DB);
    if (!week.ok) return message.setReject(week.reason);
    // ponytail: no confirmation reply yet; the items show up on My week.
    await insertItems(env.DB, week.spaceId, week.userId, await splitText(env, week.body));
  },
} satisfies ExportedHandler<CloudflareEnv>;

// Durable Objects must be exported from the entry. open-next.config.ts uses none of them today,
// so these are unbound; kept so turning on the DO queue or tag cache doesn't break the deploy.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
