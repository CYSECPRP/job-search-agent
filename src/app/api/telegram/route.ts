import { localMode } from "../../../server/store.ts";
import {
  correctWebhook,
  receiveTelegram,
  telegramEnabled,
} from "../../../server/telegram.ts";

export const runtime = "nodejs";
export async function POST(request: Request) {
  if (localMode() || !telegramEnabled())
    return new Response(null, { status: 404 });
  if (
    !correctWebhook(
      request.headers.get("x-telegram-bot-api-secret-token") ?? "",
    )
  )
    return new Response(null, { status: 403 });
  const size = Number(request.headers.get("content-length"));
  if (
    !size ||
    size > 65536 ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 413 });
  try {
    await receiveTelegram(await request.json());
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
