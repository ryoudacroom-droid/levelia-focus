import { createClient } from "npm:@supabase/supabase-js@2.120.1";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
};
const reply = (data, status = 200) => Response.json(data, { headers, status });
const denied = (error = "bad_request", status = 400) =>
  reply({ ok: false, error }, status);
const client = (key) =>
  createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get(key), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
const extractBearerToken = (req) => {
  const raw = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S{1,16384})$/i.exec(raw.trim());
  return match ? match[1].trim() : "";
};
const bounded = (value, max) =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const validEmail = (value) =>
  bounded(value, 254) && /^[^@\s]+@[^@\s]+$/.test(value);
const tooLarge = Symbol("body limit");
async function readBody(req) {
  const limit = 8192;
  if (Number(req.headers.get("content-length")) > limit) return tooLarge;
  if (!req.body) return null;
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, json = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(json + decoder.decode());
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return tooLarge;
      }
      json += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  const token = extractBearerToken(req);
  if (req.method !== "POST") {
    return token
      ? denied("method_not_allowed", 405)
      : denied("unauthorized", 401);
  }
  try {
    let payload = null;
    try {
      payload = await readBody(req);
    } catch {
      payload = null;
    }
    if (payload === tooLarge) return denied("payload_too_large", 413);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return token ? denied("invalid_json", 400) : denied("unauthorized", 401);
    }
    const { action, identifier, password, confirmation } = payload;
    const personal = action === "delete-request" || action === "reauth";
    if (personal && !token) return denied("unauthorized", 401);
    if (!personal && action !== "login" && action !== "reset") {
      return token ? denied("invalid_action") : denied("unauthorized", 401);
    }
    // Older callers include account_id. Only getUser establishes identity.
    const keys = personal
      ? ["action", "password", "confirmation", "account_id"]
      : action === "login"
        ? ["action", "identifier", "password"]
        : ["action", "identifier"];
    if (
      Object.keys(payload).some((key) => !keys.includes(key)) ||
      ("account_id" in payload && !bounded(payload.account_id, 128)) ||
      ("confirmation" in payload &&
        (typeof confirmation !== "string" || confirmation.length > 64))
    ) {
      return denied();
    }
    if (action !== "reset" && !bounded(password, 1024))
      return denied("password_required");
    if (!personal && (typeof identifier !== "string" || identifier.length > 254))
      return denied("invalid_identifier");
    const admin = client("SUPABASE_SERVICE_ROLE_KEY"),
      auth = client("SUPABASE_ANON_KEY").auth;
    const allow = async (value) => {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(value),
      );
      const { data, error } = await admin.rpc("levelia_limit", {
        subject_key: Array.from(new Uint8Array(bytes)).join("."),
      });
      return error === null && data === true;
    };
    if (personal) {
      const { data: userData, error: userError } =
        await admin.auth.getUser(token);
      const user = userData?.user;
      if (userError !== null || !bounded(user?.id, 128) || !validEmail(user.email)) {
        return denied("unauthorized", 401);
      }
      if (
        action === "delete-request" &&
        (typeof confirmation !== "string" || confirmation.trim() !== "DELETE")
      ) {
        return denied("confirmation_required", 400);
      }
      if (!(await allow("delete:" + user.id))) {
        return denied("rate_limited", 429);
      }
      const check = await auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (check.error !== null || check.data?.user?.id !== user.id) {
        return denied("invalid_credentials", 401);
      }
      await auth.signOut({ scope: "local" });
      if (action === "reauth") return reply({ ok: true, enabled: true });

      const reqResult = await admin.rpc("levelia_delete_request", {
        account_id: user.id,
      });
      if (reqResult.error !== null || reqResult.data !== true) {
        return denied("delete_request_failed", 500);
      }

      const plan = await admin.rpc("levelia_erasure_plan", {
        account_id: user.id,
      });
      if (plan.error !== null || !Array.isArray(plan.data)) {
        const msg = String(plan.error?.message ?? "");
        if (msg.includes("review required")) {
          return denied("review_required", 403);
        }
        return denied("erasure_plan_failed", 422);
      }

      const ownerPrefix = user.id + "/";
      if (
        plan.data.length > 1000 ||
        !plan.data.every(
          (path) =>
            bounded(path, 1024) &&
            path.startsWith(ownerPrefix) &&
            !path.includes("\\") &&
            path.split("/").every((part) => part && part !== "." && part !== ".."),
        )
      ) {
        return denied("invalid_storage_plan", 500);
      }
      for (let i = 0; i < plan.data.length; i += 100) {
        const batch = plan.data.slice(i, i + 100);
        if (batch.length === 0) continue;
        const result = await admin.storage
          .from("topup-receipts")
          .remove(batch);
        if (
          result?.error !== null ||
          !Array.isArray(result.data) ||
          result.data.length > batch.length ||
          !result.data.every((file) => batch.includes(file?.name))
        ) {
          return reply(
            { ok: false, partial: true, error: "storage_cleanup_failed" },
            409,
          );
        }
      }

      const deletion = await admin.auth.admin.deleteUser(user.id);
      if (deletion?.error !== null || deletion?.data?.user?.id !== user.id) {
        return reply(
          { ok: false, partial: true, error: "auth_delete_failed" },
          409,
        );
      }
      return reply({ ok: true, deleted: true });
    }
    const handle = identifier.trim().toLowerCase();
    const neutral = () => reply({ ok: true });
    if (!handle) {
      return action === "reset"
        ? neutral()
        : denied("invalid_identifier", 400);
    }
    if (!(await allow(action + ":" + handle))) {
      return action === "reset" ? neutral() : denied("rate_limited", 429);
    }
    const { data: email, error: resolveError } = await admin.rpc(
      "levelia_resolve",
      {
        identifier: handle,
      },
    );
    if (resolveError !== null) {
      return action === "reset" ? neutral() : denied("resolve_failed", 500);
    }
    if (action === "reset") {
      if (validEmail(email))
        await auth.resetPasswordForEmail(email, {
          redirectTo: "https://levelia-focus.pages.dev/?resetPassword=1",
        });
      return neutral();
    }
    if (!validEmail(email)) {
      return denied("invalid_credentials", 401);
    }
    const { data, error } = await auth.signInWithPassword({ email, password });
    if (
      error !== null ||
      !bounded(data?.session?.access_token, 16384) ||
      !bounded(data.session.refresh_token, 4096)
    ) return denied("invalid_credentials", 401);
    return reply({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch {
    return denied("internal_error", 500);
  }
});
