// Execute the edge handler against disposable, in-memory Auth and Storage adapters.
const vm = process.getBuiltinModule("node:vm"),
  assert = process.getBuiltinModule("node:assert/strict"),
  fs = process.getBuiltinModule("node:fs");
const events = [];
let handler,
  partial = true,
  deleteUserFail = false,
  planError = null,
  planPaths = ["fixture/file"],
  allowed = true;
const auth = {
  getUser: async (token) =>
    token === "valid-jwt"
      ? {
          data: { user: { id: "fixture", email: "demo@example.invalid" } },
          error: null,
        }
      : { data: { user: null }, error: { message: "invalid jwt" } },
  signInWithPassword: async ({ password }) =>
    password === "fixture"
      ? {
          data: {
            user: { id: "fixture" },
            session: { access_token: "demo", refresh_token: "demo" },
          },
          error: null,
        }
      : { data: { user: null, session: null }, error: { message: "bad" } },
  resetPasswordForEmail: async (_, options) => events.push(options.redirectTo),
  signOut: async () => {},
  admin: {
    deleteUser: async (id) => {
      events.push("delete:" + id);
      return deleteUserFail
        ? { error: { message: "auth failure" } }
        : { data: { user: { id } }, error: null };
    },
  },
};
const service = {
  auth,
  storage: {
    from: () => ({
      remove: async (paths) => {
        events.push("remove:" + paths.join(","));
        return partial
          ? { error: { message: "storage failure" }, data: null }
          : { error: null, data: paths.map((name) => ({ name })) };
      },
    }),
  },
  rpc: async (name, args) => {
    switch (name) {
      case "levelia_limit":
        return { data: allowed, error: null };
      case "levelia_resolve":
        return {
          data: args.identifier === "demo" ? "demo@example.invalid" : null,
          error: null,
        };
      case "levelia_delete_request":
        assert.equal(args.account_id, "fixture");
        events.push("request:" + args.account_id);
        return { data: true, error: null };
      case "levelia_erasure_plan":
        assert.equal(args.account_id, "fixture");
        events.push("plan:" + args.account_id);
        if (planError) return { data: null, error: { message: planError } };
        return { data: planPaths, error: null };
      default:
        throw Error();
    }
  },
};
vm.runInNewContext(
  fs
    .readFileSync("supabase/functions/account/index.js", "utf8")
    .replace(/^import .*;/, ""),
  {
    Response,
    TextDecoder,
    TextEncoder,
    crypto,
    createClient: () => service,
    Deno: {
      env: {
        get: () => "",
      },
      serve: (f) => (handler = f),
    },
  },
);
const invoke = (body, token) =>
  handler(
    new Request("https://example.invalid", {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
(async () => {
  // Unauthenticated non-login/non-reset requests return 401 Unauthorized.
  assert.equal((await invoke(undefined)).status, 401);
  assert.equal((await invoke({})).status, 401);
  assert.equal((await invoke({ action: "reauth", password: "fixture" })).status, 401);
  assert.equal(
    (
      await invoke({
        action: "delete-request",
        password: "fixture",
        confirmation: "DELETE",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await invoke(
        {
          action: "delete-request",
          password: "fixture",
          confirmation: "DELETE",
        },
        "bad-jwt",
      )
    ).status,
    401,
  );

  // Neutral password reset & anonymous username login work without user JWT.
  const reset = (identifier) =>
    invoke({ action: "reset", identifier }).then((r) => r.json());
  assert.deepEqual(await reset("demo"), await reset("missing"));
  assert.deepEqual(events, [
    "https://levelia-focus.pages.dev/?resetPassword=1",
  ]);
  assert.equal(
    (
      await invoke({
        action: "login",
        identifier: " DEMO ",
        password: "fixture",
      })
    ).status,
    200,
  );
  allowed = false;
  assert.equal(
    (await invoke({ action: "login", identifier: "demo", password: "fixture" }))
      .status,
    429,
  );
  allowed = true;

  const login = { action: "login", identifier: "demo", password: "fixture" };
  assert.deepEqual(await (await invoke(login)).json(), {
    access_token: "demo", refresh_token: "demo",
  });
  assert.equal((await invoke({ ...login, password: 123 })).status, 400);
  assert.equal((await invoke({ ...login, password: "ع".repeat(5000) })).status, 413);
  assert.equal((await invoke({ ...login, password: "x".repeat(1100) })).status, 400);
  assert.equal((await invoke({ ...login, extra: true })).status, 400);
  assert.equal((await invoke([], "valid-jwt")).status, 400);
  const signIn = auth.signInWithPassword;
  auth.signInWithPassword = async () => ({
    data: { session: { access_token: 12, refresh_token: "sample" } },
    error: null,
  });
  assert.equal((await invoke(login)).status, 401);
  const invalid = await handler(new Request("https://example.invalid", {
    method: "POST", headers: { authorization: "Bearer valid-jwt" }, body: "{",
  }));
  assert.deepEqual(await invalid.json(), { ok: false, error: "invalid_json" });
  auth.signInWithPassword = signIn;

  // Server-side validation: password required, literal "DELETE" required, password verified.
  const baseReq = {
    action: "delete-request",
    confirmation: "DELETE",
    account_id: "someone-else",
  };
  assert.equal((await invoke(baseReq, "valid-jwt")).status, 400);
  const req = { ...baseReq, password: "fixture" };
  assert.equal(
    (await invoke({ ...req, confirmation: "" }, "valid-jwt")).status,
    400,
  );
  assert.equal(
    (await invoke({ ...req, confirmation: "delete" }, "valid-jwt")).status,
    400,
  );
  assert.equal(
    (await invoke({ ...req, password: "wrong" }, "valid-jwt")).status,
    401,
  );

  // Reauth confirms hard deletion is enabled without env review flag.
  const reauthRes = await invoke({ ...req, action: "reauth" }, "valid-jwt");
  assert.equal(reauthRes.status, 200);
  assert.deepEqual(await reauthRes.json(), { ok: true, enabled: true });
  assert.equal(events.length, 1);

  // Owner/admin review_required error fails explicitly with 403 and no partial deletion.
  planError = "review required";
  const blockedRes = await invoke(req, "valid-jwt");
  assert.equal(blockedRes.status, 403);
  assert.equal((await blockedRes.json()).error, "review_required");
  planError = null;

  // Cross-user path returned by plan is refused before touching Storage.
  planPaths = ["other-user/file"];
  const badPlanRes = await invoke(req, "valid-jwt");
  assert.equal(badPlanRes.status, 500);
  assert.equal((await badPlanRes.json()).error, "invalid_storage_plan");
  planPaths = Array(1001).fill("fixture/file");
  assert.equal((await invoke(req, "valid-jwt")).status, 500);
  planPaths = ["fixture/../file"];
  assert.equal((await invoke(req, "valid-jwt")).status, 500);
  planPaths = ["fixture/file"];

  // Storage failure returns explicit 409 partial without calling deleteUser.
  const partialRes = await invoke(req, "valid-jwt");
  assert.equal(partialRes.status, 409);
  assert.equal((await partialRes.json()).partial, true);
  assert.equal(events.at(-1), "remove:fixture/file");

  // Auth delete failure returns explicit 409 partial.
  partial = false;
  deleteUserFail = true;
  const authFailRes = await invoke(req, "valid-jwt");
  assert.equal(authFailRes.status, 409);
  assert.equal((await authFailRes.json()).error, "auth_delete_failed");
  deleteUserFail = false;

  // Full hard deletion runs request -> erasure plan -> storage remove -> auth.admin.deleteUser in order.
  const okRes = await invoke(req, "valid-jwt");
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), { ok: true, deleted: true });
  assert.deepEqual(events.slice(-4), [
    "request:fixture",
    "plan:fixture",
    "remove:fixture/file",
    "delete:fixture",
  ]);
  console.log(
    "PASS isolated edge handler, 401 unauthenticated guard, neutral recovery, throttle, literal DELETE, hard deletion order and error handling",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
