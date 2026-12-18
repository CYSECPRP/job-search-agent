import { cookies } from "next/headers";
import {
  cookieName,
  exchange,
  notionEnabled,
  options,
} from "../../../server/notion.ts";

export async function GET(request: Request) {
  if (
    !notionEnabled() ||
    request.headers.get("host") !== new URL(process.env.JOB_AGENT_ORIGIN!).host
  )
    return new Response(null, { status: 404 });
  const jar = await cookies();
  const callback = new URL(request.url);
  const redirect = new URL("/#settings", process.env.JOB_AGENT_ORIGIN);
  try {
    const grant = await exchange(
      jar.get(cookieName)?.value ?? "",
      callback.searchParams.get("state") ?? "",
      callback.searchParams.get("code") ?? "",
    );
    jar.set(cookieName, grant, options);
  } catch {
    jar.delete(cookieName);
    redirect.searchParams.set("notion", "unavailable");
  }
  return Response.redirect(redirect, 303);
}
