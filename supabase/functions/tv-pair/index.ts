// Signs a TV in from a phone that is already signed in. See
// supabase/migrations/20261227120000_add_tv_pairings.sql for the flow.
//
//   start   (TV, no account)      -> { code, secret, expiresIn }
//   poll    (TV, code + secret)   -> { status: "waiting" | "approved" | "expired", tokenHash? }
//   approve (phone, signed in)    -> { ok: true }
//
// Deployed with verify_jwt = false, since the TV has no account yet; approve
// checks the caller's token itself.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

/** A code lives this long: long enough to find the phone, short enough to be useless later. */
const LIFETIME_MS = 10 * 60 * 1000;

// No 0/O, 1/I/L or 5/S: the code is read off a TV across a room.
const ALPHABET = "ABCDEFGHJKMNPQRTUVWXYZ2346789";
const CODE_LENGTH = 6;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Codes are shown in two halves ("ABC-DEF") and may be typed in any case. */
function cleanCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function expired(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() > LIFETIME_MS;
}

async function start(): Promise<Response> {
  // Old rows are cleared as new ones are made, so the table never grows.
  await admin
    .from("tv_pairings")
    .delete()
    .lt("created_at", new Date(Date.now() - LIFETIME_MS).toISOString());

  const secret = randomSecret();
  const secretHash = await sha256(secret);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const { error } = await admin.from("tv_pairings").insert({ code, secret_hash: secretHash });
    if (!error) return json({ code, secret, expiresIn: LIFETIME_MS / 1000 });
    if (error.code !== "23505") {
      console.error("tv-pair start:", error);
      return json({ error: "Could not make a code" }, 500);
    }
  }
  return json({ error: "Could not make a code" }, 500);
}

async function poll(code: string, secret: string): Promise<Response> {
  const { data: row, error } = await admin
    .from("tv_pairings")
    .select("code, secret_hash, token_hash, created_at")
    .eq("code", code)
    .maybeSingle();
  if (error) {
    console.error("tv-pair poll:", error);
    return json({ error: "Could not check the code" }, 500);
  }
  if (!row || row.secret_hash !== (await sha256(secret))) return json({ status: "expired" });
  if (row.token_hash) {
    // Handed over once: the row goes as soon as the TV has the token.
    await admin.from("tv_pairings").delete().eq("code", code);
    return json({ status: "approved", tokenHash: row.token_hash });
  }
  if (expired(row.created_at)) {
    await admin.from("tv_pairings").delete().eq("code", code);
    return json({ status: "expired" });
  }
  return json({ status: "waiting" });
}

async function approve(code: string, authHeader: string | null): Promise<Response> {
  const jwt = (authHeader ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Sign in on this device first" }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  const user = userData?.user;
  if (userError || !user?.email) return json({ error: "Sign in on this device first" }, 401);

  const { data: row } = await admin
    .from("tv_pairings")
    .select("code, created_at, token_hash")
    .eq("code", code)
    .maybeSingle();
  if (!row || expired(row.created_at)) {
    return json({ error: "That code has expired. Open Wazn on the TV again for a new one." }, 404);
  }
  if (row.token_hash) return json({ ok: true });

  // A magic-link token, never emailed: the TV trades it for a session of its own.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: user.email,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    console.error("tv-pair approve:", linkError);
    return json({ error: "Could not sign the TV in" }, 500);
  }

  const { error: updateError } = await admin
    .from("tv_pairings")
    .update({ user_id: user.id, token_hash: tokenHash, approved_at: new Date().toISOString() })
    .eq("code", code);
  if (updateError) {
    console.error("tv-pair approve:", updateError);
    return json({ error: "Could not sign the TV in" }, 500);
  }
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Expected JSON" }, 400);
  }

  try {
    switch (body.action) {
      case "start":
        return await start();
      case "poll":
        return await poll(cleanCode(body.code), String(body.secret ?? ""));
      case "approve":
        return await approve(cleanCode(body.code), req.headers.get("Authorization"));
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (err) {
    console.error("tv-pair:", err);
    return json({ error: "Something went wrong" }, 500);
  }
});
