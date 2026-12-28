import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/uat",
  workers: 1,                       // UAT cases share one server and run in order
  use: {
    baseURL: "http://localhost:3100",
    ...(process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}),
  },
  webServer: { command: "PORT=3100 node server/server.js", url: "http://localhost:3100/api/meta", reuseExistingServer: false },
});
