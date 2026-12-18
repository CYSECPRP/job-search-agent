import { Session } from "../ui/session";
import { Shell } from "../ui/shell";
import { WorkspaceView } from "../ui/workspace";
import { localMode } from "../server/store.ts";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <Session local={localMode()}>
      <Shell>
        <WorkspaceView />
      </Shell>
    </Session>
  );
}
