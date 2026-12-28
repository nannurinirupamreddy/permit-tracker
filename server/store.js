// In-memory store with an append-only audit log. Optional JSON-file persistence for local runs.
import fs from "node:fs";
import crypto from "node:crypto";
import { STATUS, WorkflowError, checkTransition, validateNewRequest } from "./workflow.js";

export class Store {
  constructor({ file = null, clock = () => new Date() } = {}) {
    this.file = file;
    this.clock = clock;
    this.requests = new Map();
    this.audit = [];          // append-only; there is no API to edit or delete entries
    this.seq = 0;
    if (file && fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      for (const r of data.requests) this.requests.set(r.id, r);
      this.audit = data.audit;
      this.seq = data.seq;
    }
  }

  #save() {
    if (!this.file) return;
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({ requests: [...this.requests.values()], audit: this.audit, seq: this.seq }));
    fs.renameSync(tmp, this.file);   // atomic replace, so a crash never leaves a half-written file
  }

  #log(requestId, user, action, from, to, note) {
    this.audit.push({
      id: crypto.randomUUID(), requestId, at: this.clock().toISOString(),
      userId: user.id, role: user.role, action, from, to, note: note ?? null,
    });
  }

  create(user, body) {
    if (user.role !== "resident") throw new WorkflowError(403, "wrong_role", "Only residents can submit requests");
    const errors = validateNewRequest(body);
    if (Object.keys(errors).length) {
      const e = new WorkflowError(422, "invalid", "Invalid request");
      e.fields = errors;
      throw e;
    }
    this.seq += 1;
    const now = this.clock().toISOString();
    const r = {
      id: `PR-${String(this.seq).padStart(4, "0")}`, ownerId: user.id,
      type: body.type, address: body.address.trim(), description: body.description.trim(),
      status: STATUS.SUBMITTED, createdAt: now, updatedAt: now, version: 1,
    };
    this.requests.set(r.id, r);
    this.#log(r.id, user, "submit", null, r.status, null);
    this.#save();
    return r;
  }

  get(user, id) {
    const r = this.requests.get(id);
    if (!r || (user.role === "resident" && r.ownerId !== user.id))
      throw new WorkflowError(404, "not_found", "Request not found");   // residents can't probe others' ids
    return r;
  }

  list(user, { status } = {}) {
    let rs = [...this.requests.values()];
    if (user.role === "resident") rs = rs.filter((r) => r.ownerId === user.id);
    if (status) rs = rs.filter((r) => r.status === status);
    return rs.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  transition(user, id, action, note, expectedVersion) {
    const r = this.get(user, id);
    if (expectedVersion !== undefined && expectedVersion !== r.version)
      throw new WorkflowError(409, "stale", `Request changed since you loaded it (now version ${r.version})`);
    const to = checkTransition(r, action, user, note);
    const from = r.status;
    r.status = to;
    r.version += 1;
    r.updatedAt = this.clock().toISOString();
    this.#log(r.id, user, action, from, to, note?.trim());
    this.#save();
    return r;
  }

  auditFor(user, id) {
    this.get(user, id);   // same visibility rule as the request itself
    return this.audit.filter((a) => a.requestId === id);
  }
}
