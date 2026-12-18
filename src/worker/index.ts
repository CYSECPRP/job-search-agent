import { scan } from "../server/discovery.ts";
import { claimScheduled, load, localMode, save } from "../server/store.ts";

if (localMode())
  throw new Error(
    "The standalone worker requires hosted Postgres. Use Run search for local scans.",
  );

export async function runDue() {
  for (let count = 0; count < 12; count++) {
    const owner = await claimScheduled();
    if (!owner) return;
    try {
      const { payload, revision } = await load(owner);
      if (!payload.preferences.interval) continue;
      await scan(payload);
      await save(owner, revision, payload, true);
    } catch {
      console.warn("A scan could not finish. Its lease will expire.");
    }
  }
}

await runDue();
