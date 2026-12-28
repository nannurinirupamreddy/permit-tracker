import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ACTIONS, STATUS, checkTransition, availableActions, validateNewRequest } from "../../server/workflow.js";
import { Store } from "../../server/store.js";
import { makeHandler } from "../../server/app.js";
import { handler as lambda } from "../../server/lambda.js";

const ana = { id: "ana", role: "resident" };
const ben = { id: "ben", role: "resident" };
const chris = { id: "chris", role: "staff" };
const good = { type: "building", address: "12 Nassau St, Princeton", description: "Add a rear deck, 12x16 ft." };

describe("transition matrix", () => {
  // Every action from every status: allowed exactly when the status is in the rule's `from` list.
  const cases = [];
  for (const [action, rule] of Object.entries(ACTIONS))
    for (const status of Object.values(STATUS)) cases.push([action, status, rule.from.includes(status)]);

  it.each(cases)("%s from %s -> allowed=%s", (action, status, allowed) => {
    const rule = ACTIONS[action];
    const user = rule.role === "staff" ? chris : ana;
    const req = { status, ownerId: "ana" };
    const run = () => checkTransition(req, action, user, "enough detail");
    if (allowed) expect(run()).toBe(rule.to);
    else expect(run).toThrow(expect.objectContaining({ status: 409, code: "invalid_transition" }));
  });
});

describe("permissions and notes", () => {
  it("residents cannot run staff actions", () => {
    expect(() => checkTransition({ status: STATUS.DECISION, ownerId: "ana" }, "approve", ana))
      .toThrow(expect.objectContaining({ status: 403, code: "wrong_role" }));
  });
  it("only the owner can withdraw or provide info", () => {
    expect(() => checkTransition({ status: STATUS.SUBMITTED, ownerId: "ana" }, "withdraw", ben))
      .toThrow(expect.objectContaining({ code: "not_owner" }));
  });
  it("deny and request_info need a note", () => {
    expect(() => checkTransition({ status: STATUS.DECISION }, "deny", chris, " "))
      .toThrow(expect.objectContaining({ code: "note_required" }));
  });
  it("availableActions only offers what the user may do", () => {
    expect(availableActions({ status: STATUS.SUBMITTED, ownerId: "ana" }, ana)).toEqual(["withdraw"]);
    expect(availableActions({ status: STATUS.SUBMITTED, ownerId: "ana" }, ben)).toEqual([]);
    expect(availableActions({ status: STATUS.SUBMITTED, ownerId: "ana" }, chris)).toEqual(["start_intake"]);
    expect(availableActions({ status: STATUS.APPROVED, ownerId: "ana" }, chris)).toEqual([]);
  });
});

describe("validation", () => {
  it("accepts a complete request", () => expect(validateNewRequest(good)).toEqual({}));
  it("flags every bad field", () => {
    expect(Object.keys(validateNewRequest({ type: "pool", address: "x", description: "short" })).sort())
      .toEqual(["address", "description", "type"]);
  });
});

describe("store and audit log", () => {
  it("records every change in order and is visible only to the owner and staff", () => {
    const s = new Store();
    const r = s.create(ana, good);
    s.transition(chris, r.id, "start_intake");
    s.transition(chris, r.id, "request_info", "Need a site plan");
    s.transition(ana, r.id, "provide_info", "Site plan attached");
    s.transition(chris, r.id, "send_to_technical");
    s.transition(chris, r.id, "send_to_decision");
    s.transition(chris, r.id, "approve");
    const log = s.auditFor(chris, r.id);
    expect(log.map((a) => a.to)).toEqual([
      "SUBMITTED", "INTAKE_REVIEW", "INFO_REQUESTED", "INTAKE_REVIEW", "TECHNICAL_REVIEW", "DECISION", "APPROVED"]);
    expect(log[2]).toMatchObject({ userId: "chris", from: "INTAKE_REVIEW", note: "Need a site plan" });
    expect(s.auditFor(ana, r.id)).toHaveLength(7);
    expect(() => s.auditFor(ben, r.id)).toThrow(expect.objectContaining({ status: 404 }));
  });
  it("residents only list their own requests; staff see all", () => {
    const s = new Store();
    s.create(ana, good); s.create(ben, good);
    expect(s.list(ana)).toHaveLength(1);
    expect(s.list(chris)).toHaveLength(2);
    expect(s.list(chris, { status: "SUBMITTED" })).toHaveLength(2);
  });
  it("rejects a stale version so two reviewers can't both act on old data", () => {
    const s = new Store();
    const r = s.create(ana, good);
    s.transition(chris, r.id, "start_intake", undefined, 1);
    expect(() => s.transition(chris, r.id, "send_to_technical", undefined, 1))
      .toThrow(expect.objectContaining({ status: 409, code: "stale" }));
    expect(s.get(chris, r.id).status).toBe("INTAKE_REVIEW");
  });
  it("a failed transition changes nothing and logs nothing", () => {
    const s = new Store();
    const r = s.create(ana, good);
    expect(() => s.transition(chris, r.id, "approve")).toThrow();
    expect(s.get(chris, r.id)).toMatchObject({ status: "SUBMITTED", version: 1 });
    expect(s.auditFor(chris, r.id)).toHaveLength(1);
  });
  it("persists to a JSON file and reloads it", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pt-")), "data.json");
    const r = new Store({ file }).create(ana, good);
    const again = new Store({ file });
    expect(again.get(ana, r.id).address).toBe(good.address);
    expect(again.auditFor(ana, r.id)).toHaveLength(1);
  });
});

describe("HTTP handler and Lambda adapter", () => {
  const h = makeHandler(new Store());
  const call = (method, p, token, body) => h({ method, path: p, headers: token ? { authorization: `Bearer ${token}` } : {},
                                                  body: body ? JSON.stringify(body) : null });
  it("requires auth, validates input, and returns allowed actions", async () => {
    expect((await call("GET", "/api/requests")).status).toBe(401);
    const bad = await call("POST", "/api/requests", "resident-ana", { type: "pool" });
    expect(bad.status).toBe(422);
    expect(JSON.parse(bad.body).fields).toHaveProperty("address");
    const ok = await call("POST", "/api/requests", "resident-ana", good);
    expect(ok.status).toBe(201);
    expect(JSON.parse(ok.body).actions).toEqual(["withdraw"]);
  });
  it("Lambda handler serves an API Gateway v2 event", async () => {
    const res = await lambda({ rawPath: "/api/requests", rawQueryString: "",
      requestContext: { http: { method: "POST" } }, headers: { Authorization: "Bearer resident-ben" },
      body: Buffer.from(JSON.stringify(good)).toString("base64"), isBase64Encoded: true });
    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.body)).toMatchObject({ id: "PR-0001", ownerId: "ben", status: "SUBMITTED" });
  });
});
