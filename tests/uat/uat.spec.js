// User acceptance tests. Each test matches a case in docs/UAT.md (UAT-01 ... UAT-10).
import { test, expect } from "@playwright/test";

async function signIn(page, label) {
  await page.goto("/");
  await page.getByLabel("Account").selectOption({ label });
}
async function submitRequest(page, address, description = "Replace the front porch steps and railing.") {
  await page.getByLabel("Address").fill(address);
  await page.getByLabel("Description").fill(description);
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByRole("status")).toContainText("Submitted PR-");
  return (await page.getByRole("status").textContent()).match(/PR-\d{4}/)[0];
}
async function open(page, id) {
  await page.getByRole("button", { name: id, exact: true }).click();
  await expect(page.getByRole("region", { name: "Request detail" })).toContainText(id);
}
const AFTER = { "Start intake": "Intake review", "Request info": "Info requested", "Send info": "Intake review",
  "Send to technical review": "Technical review", "Send to decision": "Decision", "Approve": "Approved",
  "Deny": "Denied", "Withdraw": "Withdrawn" };

/** Click an action, then wait until the page shows the new status, as a user would before the next step. */
async function act(page, action, note, { expectBlocked = false } = {}) {
  if (note) await page.getByLabel("Note").fill(note);
  await page.getByRole("button", { name: action }).click();
  if (!expectBlocked) await expect(page.getByRole("region", { name: "Request detail" }).getByRole("heading", { level: 2 }))
    .toContainText(AFTER[action]);
}
const detail = (page) => page.getByRole("region", { name: "Request detail" });

test.describe.configure({ mode: "serial" });
let approvedId, infoId;

test("UAT-01 resident submits a valid request and sees it as Submitted", async ({ page }) => {
  await signIn(page, "Ana Diaz (resident)");
  approvedId = await submitRequest(page, "12 Nassau St, Princeton NJ");
  await expect(detail(page)).toContainText("Submitted");
  await expect(page.getByRole("list", { name: "History" })).toContainText("submit");
});

test("UAT-02 invalid form shows field errors and creates nothing", async ({ page }) => {
  await signIn(page, "Ana Diaz (resident)");
  await page.getByLabel("Address").fill("x");
  await page.getByLabel("Description").fill("short");
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByText("Address must be 5-200 characters")).toBeVisible();
  await expect(page.getByText("Description must be 10-1000 characters")).toBeVisible();
  await expect(page.getByRole("region", { name: "Requests" }).locator("tbody tr")).toHaveCount(1);
});

test("UAT-03 a resident cannot see another resident's requests", async ({ page }) => {
  await signIn(page, "Ben Okafor (resident)");
  await expect(page.getByRole("region", { name: "Requests" })).toContainText("No requests.");
  const res = await page.request.get(`/api/requests/${approvedId}`, { headers: { authorization: "Bearer resident-ben" } });
  expect(res.status()).toBe(404);
});

test("UAT-04 staff move a request through all 4 stages to Approved", async ({ page }) => {
  await signIn(page, "Chris Patel (staff)");
  await open(page, approvedId);
  await act(page, "Start intake");
  await expect(detail(page)).toContainText("Intake review");
  await act(page, "Send to technical review");
  await expect(detail(page)).toContainText("Technical review");
  await act(page, "Send to decision");
  await expect(detail(page)).toContainText("Decision");
  await act(page, "Approve");
  await expect(detail(page)).toContainText("Approved");
  await expect(detail(page).getByRole("button", { name: "Approve" })).toHaveCount(0);   // final: no more actions
});

test("UAT-05 resident sees the outcome and the full history", async ({ page }) => {
  await signIn(page, "Ana Diaz (resident)");
  await open(page, approvedId);
  await expect(detail(page)).toContainText("Approved");
  await expect(page.getByRole("list", { name: "History" }).locator("li")).toHaveCount(5);
});

test("UAT-06 staff request more info; the resident answers; it returns to intake", async ({ page }) => {
  await signIn(page, "Ben Okafor (resident)");
  infoId = await submitRequest(page, "4 Witherspoon St, Princeton NJ", "New sign above the shop entrance, 3x8 ft.");
  await signIn(page, "Chris Patel (staff)");
  await open(page, infoId);
  await act(page, "Start intake");
  await act(page, "Request info", "Please add the sign's mounting height");
  await expect(detail(page)).toContainText("Info requested");
  await signIn(page, "Ben Okafor (resident)");
  await open(page, infoId);
  await act(page, "Send info", "Mounted at 10 ft");
  await expect(detail(page)).toContainText("Intake review");
  await expect(page.getByRole("list", { name: "History" })).toContainText('"Mounted at 10 ft"');
});

test("UAT-07 denying without a reason is blocked; with a reason it is recorded", async ({ page }) => {
  await signIn(page, "Chris Patel (staff)");
  await open(page, infoId);
  await act(page, "Send to technical review");
  await act(page, "Send to decision");
  await act(page, "Deny", undefined, { expectBlocked: true });
  await expect(page.getByRole("alert")).toContainText("A note is required to deny");
  await expect(detail(page)).toContainText("Decision");
  await act(page, "Deny", "Sign exceeds the 24 sq ft limit");
  await expect(detail(page)).toContainText("Denied");
  await expect(page.getByRole("list", { name: "History" })).toContainText("24 sq ft");
});

test("UAT-08 resident can withdraw an open request but not a decided one", async ({ page }) => {
  await signIn(page, "Ana Diaz (resident)");
  const id = await submitRequest(page, "30 Chambers St, Princeton NJ");
  await act(page, "Withdraw");
  await expect(detail(page)).toContainText("Withdrawn");
  await open(page, approvedId);
  await expect(detail(page).getByRole("button", { name: "Withdraw" })).toHaveCount(0);
  expect(id).toMatch(/PR-\d{4}/);
});

test("UAT-09 staff queue filters by status", async ({ page }) => {
  await signIn(page, "Chris Patel (staff)");
  const rows = page.getByRole("region", { name: "Requests" }).locator("tbody tr");
  await expect(rows).toHaveCount(3);       // created in UAT-01, UAT-06, UAT-08
  await page.getByLabel("Status filter").selectOption("APPROVED");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(approvedId);
});

test("UAT-10 two reviewers acting on stale data: the second is rejected", async ({ page, browser }) => {
  await signIn(page, "Ana Diaz (resident)");
  const id = await submitRequest(page, "1 Palmer Sq, Princeton NJ");
  const other = await browser.newPage();
  await signIn(page, "Chris Patel (staff)");
  await signIn(other, "Chris Patel (staff)");
  await open(page, id);
  await open(other, id);
  await act(page, "Start intake");
  await expect(detail(page)).toContainText("Intake review");
  await act(other, "Start intake", undefined, { expectBlocked: true });   // this tab still shows version 1
  await expect(other.getByRole("alert")).toContainText("changed since you loaded it");
  const audit = await page.request.get(`/api/requests/${id}/audit`, { headers: { authorization: "Bearer staff-chris" } });
  expect((await audit.json()).length).toBe(2);           // submit + one start_intake, not two
});
