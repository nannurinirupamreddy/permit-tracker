# User Acceptance Test Plan

Each case is automated in `tests/uat/uat.spec.js` (Playwright, real browser). Cases run in order against one server.

| ID | Role | Scenario | Expected result |
|---|---|---|---|
| UAT-01 | Resident | Submit a complete building permit request | Request gets an ID (PR-0001), shows **Submitted**, history shows "submit" |
| UAT-02 | Resident | Submit with a 1-character address and a 5-character description | Field errors shown under Address and Description; no request created |
| UAT-03 | Resident | A second resident opens the first resident's request | Their list is empty; direct API access returns 404 (no leaking that the ID exists) |
| UAT-04 | Staff | Move the request: Start intake → Technical review → Decision → Approve | Status updates at each step; after Approve no action buttons remain |
| UAT-05 | Resident | Open the approved request | Shows **Approved** and all 5 history entries |
| UAT-06 | Staff + Resident | Staff request info with a note; resident replies with a note | Status goes Intake review → Info requested → Intake review; both notes in history |
| UAT-07 | Staff | Deny without a reason, then with a reason | First attempt blocked with "A note is required to deny"; second sets **Denied** and records the reason |
| UAT-08 | Resident | Withdraw an open request; try on an approved one | Open request becomes **Withdrawn**; no Withdraw button on the approved one |
| UAT-09 | Staff | Filter the queue by **Approved** | Queue shows only the 1 approved request out of 3 |
| UAT-10 | Staff (2 tabs) | Two tabs load the same request; both click Start intake | First succeeds; second is told the request changed; audit shows 1 intake, not 2 |

Result on the last run: **10/10 passed**, 3 consecutive runs.
