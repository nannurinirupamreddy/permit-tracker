// Framework-free request handler shared by the local Node server and the AWS Lambda adapter.
import { WorkflowError, availableActions, STATUS, STAGES } from "./workflow.js";
import { userFromAuth } from "./users.js";

const json = (status, body) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** req = { method, path, headers (lower-case keys), body (string|null) } -> { status, headers, body } */
export function makeHandler(store) {
  return async function handle(req) {
    try {
      if (!req.path.startsWith("/api/")) return json(404, { error: "not_found" });
      if (req.method === "GET" && req.path === "/api/meta")
        return json(200, { statuses: Object.values(STATUS), stages: STAGES });

      const user = userFromAuth(req.headers.authorization);
      if (!user) return json(401, { error: "unauthorized" });
      if (req.method === "GET" && req.path === "/api/me") return json(200, user);

      let body = null;
      if (req.body) {
        try { body = JSON.parse(req.body); } catch { return json(400, { error: "bad_json" }); }
      }

      const withActions = (r) => ({ ...r, actions: availableActions(r, user) });
      let m;
      if (req.method === "POST" && req.path === "/api/requests")
        return json(201, withActions(store.create(user, body)));
      if (req.method === "GET" && req.path === "/api/requests") {
        const status = new URLSearchParams(req.query ?? "").get("status") ?? undefined;
        return json(200, store.list(user, { status }).map(withActions));
      }
      if ((m = /^\/api\/requests\/(PR-\d{4})$/.exec(req.path)) && req.method === "GET")
        return json(200, withActions(store.get(user, m[1])));
      if ((m = /^\/api\/requests\/(PR-\d{4})\/transitions$/.exec(req.path)) && req.method === "POST")
        return json(200, withActions(store.transition(user, m[1], body?.action, body?.note, body?.version)));
      if ((m = /^\/api\/requests\/(PR-\d{4})\/audit$/.exec(req.path)) && req.method === "GET")
        return json(200, store.auditFor(user, m[1]));
      return json(404, { error: "not_found" });
    } catch (e) {
      if (e instanceof WorkflowError) return json(e.status, { error: e.code, message: e.message, fields: e.fields });
      console.error(e);
      return json(500, { error: "internal" });
    }
  };
}
