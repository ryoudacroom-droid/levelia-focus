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
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match ? match[1].trim() : "";
};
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
      payload = await req.json();
    } catch {
      payload = null;
    }
    if (!payload || typeof payload !== "object") {
      return token ? denied("invalid_json", 400) : denied("unauthorized", 401);
    }
    const { action, identifier, password, confirmation } = payload;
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
      return !error && data === true;
    };
    if (action === "delete-request" || action === "reauth") {
      if (!token) return denied("unauthorized", 401);
      const { data: userData, error: userError } =
        await admin.auth.getUser(token);
      const user = userData?.user;
      if (userError || !user?.id || !user?.email) {
        return denied("unauthorized", 401);
      }
      if (typeof password !== "string" || !password) {
        return denied("password_required", 400);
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
      if (check.error || check.data.user?.id !== user.id) {
        return denied("invalid_credentials", 401);
      }
      await auth.signOut({ scope: "local" });
      if (action === "reauth") return reply({ ok: true, enabled: true });

      const reqResult = await admin.rpc("levelia_delete_request", {
        account_id: user.id,
      });
      if (reqResult.error || !reqResult.data) {
        return denied("delete_request_failed", 500);
      }

      const plan = await admin.rpc("levelia_erasure_plan", {
        account_id: user.id,
      });
      if (plan.error || !Array.isArray(plan.data)) {
        const msg = String(plan.error?.message ?? "");
        if (msg.includes("review required")) {
          return denied("review_required", 403);
        }
        return denied("erasure_plan_failed", 422);
      }

      const ownerPrefix = user.id + "/";
      if (
        !plan.data.every(
          (path) => typeof path === "string" && path.startsWith(ownerPrefix),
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
        if (result.error) {
          return reply(
            { ok: false, partial: true, error: "storage_cleanup_failed" },
            409,
          );
        }
      }

      const deletion = await admin.auth.admin.deleteUser(user.id);
      if (deletion.error) {
        return reply(
          { ok: false, partial: true, error: "auth_delete_failed" },
          409,
        );
      }
      return reply({ ok: true, deleted: true });
    }
    if (
      !["login", "reset"].includes(action) ||
      typeof identifier !== "string" ||
      identifier.length > 254
    ) {
      return token
        ? denied("invalid_action", 400)
        : denied("unauthorized", 401);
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
    if (resolveError) {
      return action === "reset" ? neutral() : denied("resolve_failed", 500);
    }
    if (action === "reset") {
      if (email)
        await auth.resetPasswordForEmail(email, {
          redirectTo: "https://levelia-focus.pages.dev/?resetPassword=1",
        });
      return neutral();
    }
    if (!email || typeof password !== "string" || !password) {
      return denied("invalid_credentials", 401);
    }
    const { data, error } = await auth.signInWithPassword({ email, password });
    if (error || !data.session) return denied("invalid_credentials", 401);
    return reply({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch {
    return denied("internal_error", 500);
  }
});
