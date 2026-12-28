export function api(token) {
  async function call(method, path, body) {
    const res = await fetch(`/api${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(data.message ?? data.error), { data });
    return data;
  }
  return {
    me: () => call("GET", "/me"),
    list: (status) => call("GET", `/requests${status ? `?status=${status}` : ""}`),
    create: (b) => call("POST", "/requests", b),
    transition: (id, action, note, version) => call("POST", `/requests/${id}/transitions`, { action, note, version }),
    audit: (id) => call("GET", `/requests/${id}/audit`),
  };
}
