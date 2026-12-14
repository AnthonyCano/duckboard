import { githubEnv, handleEvent, verifySignature } from "@/lib/github";

// GitHub App deliveries. Outside Cloudflare Access (see README): the signature is the only gate.
export async function POST(req: Request) {
  const secret = githubEnv().GITHUB_WEBHOOK_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });
  const body = await req.text();
  if (!(await verifySignature(secret, body, req.headers.get("x-hub-signature-256")))) {
    return new Response("Bad signature", { status: 401 });
  }
  await handleEvent(req.headers.get("x-github-event"), JSON.parse(body));
  return new Response("ok");
}
