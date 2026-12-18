import { z } from "zod";
import { literal } from "./evaluation.ts";
import { replySuggestion } from "./coach.ts";
import type { Job } from "./workspace.ts";

export type MailHint = {
  subject: string;
  from: string;
  date: string;
  stage: ReturnType<typeof replySuggestion>;
};
const headerSchema = z.object({
  name: z.string(),
  value: z.string().max(3000),
});
const messageSchema = z.object({
  payload: z.object({ headers: z.array(headerSchema) }),
});

export function headerHint(message: unknown, job: Job): MailHint | undefined {
  const { payload } = messageSchema.parse(message);
  const read = (key: string) =>
    payload.headers.find((header) => header.name.toLowerCase() === key)
      ?.value || "";
  const subject = read("subject");
  const from = read("from");
  const applied = job.events.find(
    (event) => event.type === "stage" && event.stage === "Applied",
  );
  const date = Date.parse(read("date"));
  if (
    !applied ||
    !subject ||
    !Number.isFinite(date) ||
    date < Date.parse(applied.at.slice(0, 10))
  )
    return;
  if (!literal(`${subject} ${from}`, job.company)) return;
  return {
    subject,
    from,
    date: new Date(date).toISOString().slice(0, 10),
    stage: replySuggestion(subject),
  };
}

export async function inboxHeaders(
  job: Job,
  email: string,
  access: string,
  fetcher = fetch,
) {
  const get = async (path: string) => {
    const response = await fetcher(
      `https://gmail.googleapis.com/gmail/v1/users/me/${path}`,
      {
        headers: { Authorization: `Bearer ${access}` },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw new Error("Cannot read mail metadata.");
    return response.json();
  };
  if ((await get("profile?fields=emailAddress")).emailAddress !== email)
    throw new Error("Wrong account.");
  const list = z
    .object({
      messages: z
        .array(z.object({ id: z.string().regex(/^[\w-]+$/) }))
        .max(20)
        .optional(),
    })
    .parse(
      await get("messages?labelIds=INBOX&maxResults=20&fields=messages(id)"),
    );
  const hints: MailHint[] = [];
  const ids = list.messages || [];
  for (let start = 0; start < ids.length; start += 4) {
    const batch = await Promise.all(
      ids
        .slice(start, start + 4)
        .map((item) =>
          get(
            `messages/${item.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date&fields=payload(headers)`,
          ),
        ),
    );
    for (const record of batch) {
      const hint = headerHint(record, job);
      if (hint) hints.push(hint);
    }
  }
  return hints;
}
