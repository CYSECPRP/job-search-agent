import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { actions } from "../../../domain/commands.ts";
import { Problem, type Snapshot } from "../../../domain/workspace.ts";
import { execute, start, type Identity } from "../../../server/actions.ts";
import { importText } from "../../../server/documents.ts";
import { localMode, load, reserve, unchanged } from "../../../server/store.ts";
import {
  connect,
  cookieName,
  notionCommands,
  notionEnabled,
  openGrant,
  options,
  publish,
  syncNotion,
} from "../../../server/notion.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

async function identity(request: Request): Promise<Identity> {
  const host = request.headers.get("host") || "";
  const local = localMode();
  const origin = local ? `http://${host}` : process.env.JOB_AGENT_ORIGIN;
  if (
    !origin ||
    (local && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) ||
    (!local &&
      (!origin.startsWith("https://") || new URL(origin).host !== host))
  )
    throw new Problem("This host is not enabled.", 403);
  if (
    request.headers.get("x-rolelane") !== "workspace" ||
    (request.method !== "GET" && request.headers.get("origin") !== origin)
  )
    throw new Problem("Use the workspace to request this action.", 403);
  if (local) {
    const jar = await cookies();
    const stored = jar.get("rolelane-local")?.value;
    if (!stored && request.method !== "GET")
      throw new Problem("Reopen your local workspace.", 401);
    const key = stored || randomBytes(32).toString("hex");
    if (!stored)
      jar.set("rolelane-local", key, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    return {
      owner: `local:${createHash("sha256").update(key).digest("hex")}`,
      email: "",
      local,
    };
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Problem("Registration is not configured.", 503);
  const auth = request.headers
    .get("authorization")
    ?.match(/^Bearer (\S+)$/)?.[1];
  if (!auth) throw new Problem("Sign in to open this workspace.", 401);
  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const {
    data: { user },
    error,
  } = await client.auth.getUser(auth);
  if (error || !user?.email || !user.email_confirmed_at)
    throw new Problem("Sign in with a verified email address.", 401);
  const linked = user.identities?.find(
    (identity) => identity.provider === "linkedin_oidc",
  );
  const name = linked?.identity_data?.name ?? linked?.identity_data?.full_name;
  return {
    owner: user.id,
    email: user.email,
    local,
    linkedIn: linked
      ? { name: typeof name === "string" ? name.slice(0, 250) : "" }
      : undefined,
  };
}

const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Cookie, Authorization",
    },
  });

async function withIntegrations(account: Identity, snapshot: Snapshot) {
  if (!account.local && notionEnabled()) {
    const grant = (await cookies()).get(cookieName)?.value;
    const connected =
      grant &&
      (await openGrant(
        grant,
        "publish",
        process.env.JOB_AGENT_REVIEW_SECRET!,
        account.owner,
      ).catch(() => null));
    snapshot.notion = connected ? connected.name : "";
  }
  return snapshot;
}

async function handle(request: Request) {
  try {
    const account = await identity(request);
    await reserve(account.owner, "Workspace", 1, 90, 10000, 60);
    if (request.method === "GET") {
      const tag = request.headers.get("if-none-match")?.match(/^"(\d{1,9})"$/);
      if (tag && (await unchanged(account.owner, Number(tag[1]))))
        return new Response(null, {
          status: 304,
          headers: { "Cache-Control": "private, no-store" },
        });
      return json({
        snapshot: await withIntegrations(account, await start(account)),
      });
    }
    const upload = request.headers
      .get("content-type")
      ?.startsWith("multipart/form-data");
    const bytes = Number(request.headers.get("content-length"));
    if (!bytes || bytes > (upload ? 4100000 : 450000))
      throw new Problem("Check the request or file size.", 413);
    if (upload) {
      await reserve(account.owner, "Import", 1, 10, 500, 3600);
      const file = (await request.formData()).get("resume");
      if (!(file instanceof File)) throw new Problem("Select a resume.");
      return json({ text: await importText(file) });
    }
    const { revision, command, reviewKey } = z
      .object({
        reviewKey: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        revision: z.number().int().nonnegative(),
        command: z.discriminatedUnion("action", [actions, notionCommands]),
      })
      .parse(await request.json());
    if (
      command.action === "notionConnect" ||
      command.action === "notionSync" ||
      command.action === "notionPublish" ||
      command.action === "notionDisconnect"
    ) {
      if (account.local || !notionEnabled())
        throw new Problem("Notion is not enabled.", 403);
      const jar = await cookies();
      if (command.action === "notionConnect") {
        const consent = await connect(account.owner);
        jar.set(cookieName, consent.cookie, options);
        return json({ url: consent.url });
      }
      const record = await load(account.owner);
      if (record.revision !== revision)
        throw new Problem("The workspace changed. Review it again.", 409);
      if (command.action === "notionDisconnect") {
        jar.delete(cookieName);
        return json({ snapshot: { ...(await start(account)), notion: "" } });
      }
      const grant = await openGrant(
        jar.get(cookieName)?.value || "",
        "publish",
        process.env.JOB_AGENT_REVIEW_SECRET!,
        account.owner,
      );
      if (command.action === "notionSync") {
        await reserve(account.owner, "Notion sync", 1, 1, 100, 15);
        return json({
          notice: await syncNotion(
            record.payload,
            account.owner,
            grant.key,
            command.source,
            command.ids,
          ),
        });
      }
      await reserve(account.owner, "Notion", 1, 5, 400, 3600);
      return json({ url: await publish(record.payload, grant.key) });
    }
    const result = await execute(account, revision, command, reviewKey);
    if (result instanceof Response) return result;
    if (command.action === "reset" && command.scope === "all" && !account.local)
      (await cookies()).delete(cookieName);
    if (result.snapshot) await withIntegrations(account, result.snapshot);
    return json(result);
  } catch (error) {
    if (error instanceof Problem)
      return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError)
      return json(
        {
          error: error.issues
            .slice(0, 3)
            .map((item) => `${item.path.slice(1).join(".")}: ${item.message}`)
            .join(" "),
        },
        400,
      );
    return json(
      {
        error:
          "The operation could not be completed. Refresh to check the latest workspace state.",
      },
      500,
    );
  }
}

export { handle as GET, handle as POST };
