// Demo accounts. A real deployment would use the agency's SSO; tokens here are for local demos and tests.
export const USERS = {
  "resident-ana":  { id: "ana",   name: "Ana Diaz",     role: "resident" },
  "resident-ben":  { id: "ben",   name: "Ben Okafor",   role: "resident" },
  "staff-chris":   { id: "chris", name: "Chris Patel",  role: "staff" },
};

export function userFromAuth(header) {
  const m = /^Bearer (\S+)$/.exec(header ?? "");
  return m ? USERS[m[1]] ?? null : null;
}
