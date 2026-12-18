import { setTimeout as delay } from "node:timers/promises";
import { runDue } from "../server/automation.ts";
import { localMode } from "../server/store.ts";
import { registerWebhook, sendAlert } from "../server/telegram.ts";

if (localMode())
  throw new Error(
    "The standalone worker requires hosted Postgres. Use Run search for local scans.",
  );

if (process.argv.includes("--register-telegram")) {
  try {
    await registerWebhook();
    console.log("Telegram webhook registered.");
  } catch {
    console.error(
      "Webhook registration failed. Check the personal bot and HTTPS configuration.",
    );
    process.exitCode = 1;
  }
} else {
  do {
    await runDue(sendAlert);
    if (process.argv.includes("--once")) break;
    await delay(10000);
  } while (true);
}
