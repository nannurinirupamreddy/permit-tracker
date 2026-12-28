import React, { useEffect, useState, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { api } from "./api.js";
import "./style.css";

const ACCOUNTS = [
  { token: "resident-ana", label: "Ana Diaz (resident)" },
  { token: "resident-ben", label: "Ben Okafor (resident)" },
  { token: "staff-chris", label: "Chris Patel (staff)" },
];
const LABEL = {
  SUBMITTED: "Submitted", INTAKE_REVIEW: "Intake review", INFO_REQUESTED: "Info requested",
  TECHNICAL_REVIEW: "Technical review", DECISION: "Decision", APPROVED: "Approved", DENIED: "Denied", WITHDRAWN: "Withdrawn",
};
const ACTION_LABEL = {
  start_intake: "Start intake", request_info: "Request info", provide_info: "Send info",
  send_to_technical: "Send to technical review", send_to_decision: "Send to decision",
  approve: "Approve", deny: "Deny", withdraw: "Withdraw",
};

function App() {
  const [token, setToken] = useState(null);
  const [me, setMe] = useState(null);
  if (!token)
    return (
      <main>
        <h1>Permit Request Tracker</h1>
        <label>Sign in as{" "}
          <select aria-label="Account" defaultValue="" onChange={(e) => setToken(e.target.value)}>
            <option value="" disabled>Choose an account</option>
            {ACCOUNTS.map((a) => <option key={a.token} value={a.token}>{a.label}</option>)}
          </select>
        </label>
      </main>
    );
  return <Workspace token={token} onSignOut={() => { setToken(null); setMe(null); }} me={me} setMe={setMe} />;
}

function Workspace({ token, onSignOut, me, setMe }) {
  const client = api(token);
  const [requests, setRequests] = useState([]);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setRequests(await client.list(filter || undefined));
  }, [token, filter]);
  useEffect(() => { client.me().then(setMe); }, [token]);
  useEffect(() => { refresh(); }, [refresh]);
  if (!me) return null;
  const current = requests.find((r) => r.id === selected) ?? null;
  return (
    <main>
      <header>
        <h1>Permit Request Tracker</h1>
        <span>Signed in as <strong>{me.name}</strong> ({me.role}) <button onClick={onSignOut}>Sign out</button></span>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {me.role === "resident" && <NewRequest client={client} onCreated={(r) => { setError(""); refresh(); setSelected(r.id); }} />}
      <section aria-label="Requests">
        <h2>{me.role === "staff" ? "Review queue" : "My requests"}</h2>
        {me.role === "staff" && (
          <label>Status{" "}
            <select aria-label="Status filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All</option>
              {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        )}
        {requests.length === 0 ? <p>No requests.</p> : (
          <table>
            <thead><tr><th>ID</th><th>Type</th><th>Address</th><th>Status</th></tr></thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id} onClick={() => setSelected(r.id)} className={r.id === selected ? "sel" : ""}>
                  <td><button className="link" onClick={() => setSelected(r.id)}>{r.id}</button></td>
                  <td>{r.type}</td><td>{r.address}</td><td data-status={r.status}>{LABEL[r.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {current && <Detail key={current.id + current.version} client={client} request={current}
        onChanged={() => refresh()} onError={setError} />}
    </main>
  );
}

function NewRequest({ client, onCreated }) {
  const [fields, setFields] = useState({});
  const [msg, setMsg] = useState("");
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const r = await client.create({ type: f.get("type"), address: f.get("address"), description: f.get("description") });
      e.target.reset(); setFields({}); setMsg(`Submitted ${r.id}`); onCreated(r);
    } catch (err) { setFields(err.data?.fields ?? {}); setMsg(""); }
  }
  return (
    <form onSubmit={submit} aria-label="New permit request">
      <h2>New permit request</h2>
      <label>Permit type
        <select name="type" defaultValue="building">
          <option value="building">Building</option><option value="electrical">Electrical</option>
          <option value="plumbing">Plumbing</option><option value="signage">Signage</option>
        </select>
      </label>
      <label>Address<input name="address" /></label>
      {fields.address && <span className="error">Address {fields.address}</span>}
      <label>Description<textarea name="description" rows={3} /></label>
      {fields.description && <span className="error">Description {fields.description}</span>}
      <button type="submit">Submit request</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

function Detail({ client, request, onChanged, onError }) {
  const [audit, setAudit] = useState([]);
  const [note, setNote] = useState("");
  useEffect(() => { client.audit(request.id).then(setAudit); }, [request.id, request.version]);
  async function act(action) {
    try {
      await client.transition(request.id, action, note || undefined, request.version);
      setNote(""); onError(""); onChanged();
    } catch (err) { onError(err.message); }
  }
  return (
    <section aria-label="Request detail">
      <h2>{request.id}: {LABEL[request.status]}</h2>
      <p>{request.type} permit at {request.address}</p>
      <p>{request.description}</p>
      {request.actions.length > 0 && (
        <div className="actions">
          <label>Note<input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {request.actions.map((a) => <button key={a} onClick={() => act(a)}>{ACTION_LABEL[a]}</button>)}
        </div>
      )}
      <h3>History</h3>
      <ol aria-label="History">
        {audit.map((a) => (
          <li key={a.id}>{new Date(a.at).toLocaleString()}: {a.userId} ({a.role}) {a.action}
            {a.from ? ` ${LABEL[a.from]} → ` : " → "}{LABEL[a.to]}{a.note ? `: "${a.note}"` : ""}</li>
        ))}
      </ol>
    </section>
  );
}

createRoot(document.getElementById("root")).render(<App />);
