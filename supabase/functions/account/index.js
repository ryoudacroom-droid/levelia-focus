import { createClient } from "npm:@supabase/supabase-js@2.120.1";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
};
const reply = (data, status = 200) => Response.json(data, { headers, status });
const denied = () => reply({ ok: false }, 400);
const client = (key) =>
  createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get(key), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return denied();
  try {
    const { action, identifier, password, confirmation, permanent } =
      await req.json();
    const admin = client("SUPABASE_SERVICE_ROLE_KEY"),
      auth = client("SUPABASE_ANON_KEY").auth;
    const allow = async (value) => {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(value),
      );
      const { data } = await admin.rpc("levelia_limit", {
        subject_key: Array.from(new Uint8Array(bytes)).join("."),
      });
      return data === true;
    };
    if (action === "delete-request" || action === "reauth") {
      const {
        data: { user },
      } = await admin.auth.getUser(
        (req.headers.get("authorization") ?? "").replace(/^Bearer /i, ""),
      );
      if (
        !user?.email ||
        (action === "delete-request" &&
          confirmation?.trim().toUpperCase() !== "DELETE") ||
        !password ||
        !(await allow("delete:" + user.id))
      )
        return denied();
      const check = await auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (check.error || check.data.user?.id !== user.id) return denied();
      await auth.signOut({ scope: "local" });
      const enabled = Deno.env.get("LEVELIA_ERASURE_REVIEWED") === "true";
      if (action === "reauth") return reply({ ok: true, enabled });
      const { data } = await admin.rpc("levelia_delete_request", {
        account_id: user.id,
      });
      if (!data) return denied();
      if (!enabled || permanent !== true)
        return reply({ ok: true, queued: true });
      const plan = await admin.rpc("levelia_erasure_plan", {
        account_id: user.id,
      });
      if (plan.error || !Array.isArray(plan.data)) return denied();
      for (let i = 0; i < plan.data.length; i += 100) {
        const result = await admin.storage
          .from("topup-receipts")
          .remove(plan.data.slice(i, i + 100));
        if (result.error) return reply({ partial: true }, 409);
      }
      const deletion = await admin.auth.admin.deleteUser(user.id);
      if (deletion.error) return reply({ partial: true }, 409);
      return reply({ ok: true, deleted: true });
    }
    if (
      !["login", "reset"].includes(action) ||
      typeof identifier !== "string" ||
      identifier.length > 254
    )
      return denied();
    const handle = identifier.trim().toLowerCase();
    const neutral = () => reply({ ok: true });
    if (!handle || !(await allow(action + ":" + handle)))
      return action === "reset" ? neutral() : denied();
    const { data: email } = await admin.rpc("levelia_resolve", {
      identifier: handle,
    });
    if (action === "reset") {
      if (email)
        await auth.resetPasswordForEmail(email, {
          redirectTo: "https://levelia-focus.pages.dev/?resetPassword=1",
        });
      return neutral();
    }
    if (!email || !password) return denied();
    const { data, error } = await auth.signInWithPassword({ email, password });
    if (error || !data.session) return denied();
    return reply({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch {
    return denied();
  }
});
