# Permit Request Tracker

A small government-style workflow app. **Residents** submit permit requests; **staff** move them through 4 review stages; every change is kept in an **append-only audit log** that both sides can read.

**Stack:** React (Vite) front end · Node.js API with no framework · runs locally or as an **AWS Lambda** handler for API Gateway (HTTP API) · Vitest · Playwright.

```
Submitted → Intake review → Technical review → Decision → Approved / Denied
                 ↕ Info requested (resident must reply)        Withdrawn (resident, before a decision)
```

## Rules the API enforces
- **Roles**: only staff move a request between stages; only the resident who filed it can reply to an info request or withdraw it. Residents can't see each other's requests, and a request they can't see returns **404**, so IDs can't be probed.
- **Valid transitions only**: an action from the wrong stage returns **409** with the reason; nothing changes and nothing is logged.
- **Reasons required**: denying or requesting info needs a note, which goes into the history.
- **No double processing**: every change sends the version the reviewer was looking at; if someone else changed the request first, the second action is rejected (**409 stale**).
- **Audit log**: who, when, from-stage, to-stage and note for every change; there is no API to edit or delete it.
- **Validation**: permit type from a fixed list, address 5–200 chars, description 10–1000 chars, with errors per field.

The workflow rules are pure functions in `server/workflow.js`; the same request handler (`server/app.js`) serves the local Node server and the Lambda adapter (`server/lambda.js`).

## Tests
- **77 unit tests** (Vitest): every action tried from every status (a 64-case matrix), roles, notes, validation, audit order, stale-version rejection, JSON persistence, and a Lambda call with an API Gateway v2 event.
- **10 user acceptance tests** (Playwright in Chrome), written up in [`docs/UAT.md`](docs/UAT.md): submit, field errors, privacy between residents, full approval path, info request and reply, deny without/with a reason, withdraw, queue filter, and two reviewers acting on stale data. 10/10 passed on 3 consecutive runs.

Docs for users: [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md).

## Run
```bash
npm install
npm test                 # unit tests
npm run build            # builds the React app into web/dist
npm start                # http://localhost:3000 (DATA_FILE=data.json to keep data between restarts)
npx playwright install chromium && npx playwright test   # UAT
```
Demo accounts: Ana Diaz and Ben Okafor (residents), Chris Patel (staff).

## Limits
- Demo sign-in uses fixed tokens; a real deployment would use the agency's single sign-on.
- Data lives in memory (optionally a JSON file). On Lambda each instance has its own memory, so a deployment would put the store behind DynamoDB; `Store` is the one class to swap. The Lambda handler is tested with a sample API Gateway event but has not been deployed.
