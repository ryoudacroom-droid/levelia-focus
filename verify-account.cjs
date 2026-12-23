// Execute the edge handler against disposable, in-memory Auth and Storage adapters.
const vm = require("node:vm"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const events = [];
let handler,
  enabled = false,
  partial = true,
  allowed = true;
const auth = {
  getUser: async () => ({
    data: { user: { id: "fixture", email: "demo@example.invalid" } },
  }),
  signInWithPassword: async ({ password }) =>
    password === "fixture"
      ? {
          data: {
            user: { id: "fixture" },
            session: { access_token: "demo", refresh_token: "demo" },
          },
        }
      : { error: true },
  resetPasswordForEmail: async (_, options) => events.push(options.redirectTo),
  signOut: async () => {},
  admin: {
    deleteUser: async (id) => {
      events.push("delete:" + id);
      return {};
    },
  },
};
const service = {
  auth,
  storage: {
    from: () => ({
      remove: async () => {
        events.push("remove");
        return { error: partial };
      },
    }),
  },
  rpc: async (name, args) => {
    switch (name) {
      case "levelia_limit":
        return { data: allowed };
      case "levelia_resolve":
        return {
          data: args.identifier === "demo" ? "demo@example.invalid" : null,
        };
      case "levelia_delete_request":
        assert.equal(args.account_id, "fixture");
        return { data: true };
      case "levelia_erasure_plan":
        return { data: ["fixture/file"] };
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
    TextEncoder,
    crypto,
    createClient: () => service,
    Deno: {
      env: {
        get: (k) => (k === "LEVELIA_ERASURE_REVIEWED" ? String(enabled) : ""),
      },
      serve: (f) => (handler = f),
    },
  },
);
const invoke = (body) =>
  handler(
    new Request("https://example.invalid", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
(async () => {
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
    400,
  );
  allowed = true;
  const req = {
    action: "delete-request",
    confirmation: " delete ",
    permanent: true,
  };
  assert.equal((await invoke(req)).status, 400);
  req.password = "fixture";
  assert.equal((await invoke({ ...req, confirmation: "" })).status, 400);
  assert.equal((await (await invoke(req)).json()).queued, true);
  assert.equal(events.length, 1);
  enabled = true;
  assert.equal((await invoke({ ...req, action: "reauth" })).status, 200);
  assert.equal(events.length, 1);
  assert.equal((await invoke(req)).status, 409);
  assert.equal(events.at(-1), "remove");
  partial = false;
  assert.equal((await (await invoke(req)).json()).deleted, true);
  assert.deepEqual(events.slice(-2), ["remove", "delete:fixture"]);
  console.log(
    "PASS isolated edge handler, neutral recovery, throttle, reauthentication, review gate, partial removal and retry",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
