// Permit request workflow: pure functions, no I/O, so every rule is unit-testable.

export const STATUS = {
  SUBMITTED: "SUBMITTED",
  INTAKE_REVIEW: "INTAKE_REVIEW",
  INFO_REQUESTED: "INFO_REQUESTED",
  TECHNICAL_REVIEW: "TECHNICAL_REVIEW",
  DECISION: "DECISION",
  APPROVED: "APPROVED",
  DENIED: "DENIED",
  WITHDRAWN: "WITHDRAWN",
};

export const FINAL = new Set([STATUS.APPROVED, STATUS.DENIED, STATUS.WITHDRAWN]);

// The 4 review stages a request moves through before a final outcome.
export const STAGES = [STATUS.SUBMITTED, STATUS.INTAKE_REVIEW, STATUS.TECHNICAL_REVIEW, STATUS.DECISION];

export const PERMIT_TYPES = ["building", "electrical", "plumbing", "signage"];

// action -> { from: allowed statuses, to, role, noteRequired, ownerOnly }
export const ACTIONS = {
  start_intake:      { from: [STATUS.SUBMITTED], to: STATUS.INTAKE_REVIEW, role: "staff" },
  request_info:      { from: [STATUS.INTAKE_REVIEW, STATUS.TECHNICAL_REVIEW], to: STATUS.INFO_REQUESTED, role: "staff", noteRequired: true },
  provide_info:      { from: [STATUS.INFO_REQUESTED], to: STATUS.INTAKE_REVIEW, role: "resident", noteRequired: true, ownerOnly: true },
  send_to_technical: { from: [STATUS.INTAKE_REVIEW], to: STATUS.TECHNICAL_REVIEW, role: "staff" },
  send_to_decision:  { from: [STATUS.TECHNICAL_REVIEW], to: STATUS.DECISION, role: "staff" },
  approve:           { from: [STATUS.DECISION], to: STATUS.APPROVED, role: "staff" },
  deny:              { from: [STATUS.DECISION], to: STATUS.DENIED, role: "staff", noteRequired: true },
  withdraw:          { from: [STATUS.SUBMITTED, STATUS.INTAKE_REVIEW, STATUS.INFO_REQUESTED, STATUS.TECHNICAL_REVIEW],
                       to: STATUS.WITHDRAWN, role: "resident", ownerOnly: true },
};

export class WorkflowError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;   // HTTP status to return
    this.code = code;       // machine-readable reason
  }
}

export function validateNewRequest(body) {
  const errors = {};
  const b = body ?? {};
  if (!PERMIT_TYPES.includes(b.type)) errors.type = `must be one of ${PERMIT_TYPES.join(", ")}`;
  if (typeof b.address !== "string" || b.address.trim().length < 5 || b.address.length > 200)
    errors.address = "must be 5-200 characters";
  if (typeof b.description !== "string" || b.description.trim().length < 10 || b.description.length > 1000)
    errors.description = "must be 10-1000 characters";
  return errors;
}

/** Check one transition and return the new status. Throws WorkflowError with the reason. */
export function checkTransition(request, action, user, note) {
  const rule = ACTIONS[action];
  if (!rule) throw new WorkflowError(400, "unknown_action", `Unknown action: ${action}`);
  if (user.role !== rule.role) throw new WorkflowError(403, "wrong_role", `Only ${rule.role} can ${action}`);
  if (rule.ownerOnly && request.ownerId !== user.id) throw new WorkflowError(403, "not_owner", "Only the requester can do this");
  if (!rule.from.includes(request.status))
    throw new WorkflowError(409, "invalid_transition", `Cannot ${action} from ${request.status}`);
  if (rule.noteRequired && (typeof note !== "string" || note.trim().length < 3))
    throw new WorkflowError(400, "note_required", `A note is required to ${action}`);
  return rule.to;
}

/** Actions this user may take on this request right now (drives the UI buttons). */
export function availableActions(request, user) {
  return Object.entries(ACTIONS)
    .filter(([, r]) => r.role === user.role && r.from.includes(request.status) && (!r.ownerOnly || request.ownerId === user.id))
    .map(([name]) => name);
}
