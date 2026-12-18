import { defineConfig } from "@playwright/test";

const port = Number(process.env.TEST_PORT || 3000);

export default defineConfig({
  testDir: "./tests",
  webServer: {
    command: `npm run start -- --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    env: {
      JOB_AGENT_LOCAL: "1",
      JOB_AGENT_DATABASE_URL: "",
      JOB_AGENT_AI_ENABLED: "0",
      JOB_AGENT_GMAIL_ENABLED: "0",
      JOB_AGENT_TEMPORARY_STORE: "1",
      JOB_AGENT_BOARDS: "Greenhouse:cloudflare,Greenhouse:stripe",
    },
  },
});
