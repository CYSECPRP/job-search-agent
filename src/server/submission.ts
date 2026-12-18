import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";
import { z } from "zod";
import {
  addEvent,
  iso,
  Problem,
  type Job,
  type Workspace,
} from "../domain/workspace.ts";
import {
  hasApplied,
  pending,
  preflight,
  postingTerms,
} from "../domain/application.ts";
import { localMode, reserve, save } from "./store.ts";
import { fetchPosting, sameRole } from "./discovery.ts";
import { kitPdf, unsupported } from "./kit.ts";

const routeSchema = z.object({
  company: z.string(),
  title: z.string(),
  url: z.url({ protocol: /^https$/ }),
  to: z.email(),
  expires: z.iso.date(),
});
type Route = z.infer<typeof routeSchema>;
function routes(): Route[] {
  if (
    localMode() ||
    process.env.JOB_AGENT_GMAIL_ENABLED !== "1" ||
    !process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    (process.env.JOB_AGENT_REVIEW_SECRET?.length ?? 0) < 32
  )
    return [];
  return z
    .array(routeSchema)
    .parse(JSON.parse(process.env.JOB_AGENT_EMAIL_ROUTES || "[]"));
}
export const gmailEnabled = () => routes().length > 0;

export function emailRoute(job: Job, verified = routes()) {
  if (job.source === "Sample") return;
  return verified.find(
    (route) =>
      route.company === job.company &&
      route.title === job.title &&
      route.url === job.url &&
      route.expires >= iso().slice(0, 10) &&
      job.description
        .split("\n")
        .some(
          (line) =>
            /\b(?:apply|application|send|submit|email)\b/i.test(line) &&
            line
              .match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)
              ?.some((value) => value.toLowerCase() === route.to.toLowerCase()),
        ),
  );
}

export function attachmentKinds(job: Job) {
  const { docs } = job.kits[0];
  return docs.includeLetter
    ? [docs.attach, "Cover letter" as const]
    : [docs.attach];
}

export function reviewKey(workspace: Workspace, job: Job) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        workspace.profileVersion,
        job.id,
        job.stage,
        job.kits[0]?.id,
        job.company,
        job.title,
        job.description,
        job.location,
        job.mode,
        job.type,
        job.salary,
        job.deadline,
        job.url,
        job.applyUrl,
        job.formUrl,
        job.resolvedForm?.original,
        job.resolvedForm?.target,
        job.verifiedAt,
        !!job.closed,
        job.submission?.at,
        job.submission?.state,
        job.automation?.state,
        job.questions.map((field) => [
          field.prompt,
          field.required,
          field.limit,
          field.unit,
        ]),
      ]),
    )
    .digest("hex");
}

export async function envelope(
  owner: string,
  _revision: number,
  workspace: Workspace,
  job: Job,
  from: string,
  to: string,
  expires: number,
  secret: string,
) {
  const kit = job.kits[0];
  if (!kit) throw new Problem("Prepare a kit before review.");
  const issues = preflight(workspace, job, kit);
  if (
    workspace.jobs.some(
      (other) =>
        other.id !== job.id &&
        sameRole(other, job) &&
        (hasApplied(other) || pending(other)),
    )
  )
    issues.push("Another channel already has this role. Verify it manually.");
  if (from !== workspace.profile.email || !from)
    issues.push("The verified sender must match your profile.");
  const { docs } = kit;
  const fields = [
    docs.subject,
    docs.body,
    ...attachmentKinds(job).map((kind) => docs[kind]),
  ];
  const unknown = unsupported(fields.join("\n"), workspace.profile, job);
  if (unknown.length)
    issues.push(
      `Unverified details: ${unknown.join(", ")}. Confirm them in your profile first.`,
    );
  if (issues.length) throw new Problem(issues.join(" "));
  const attachments = await Promise.all(
    attachmentKinds(job).map(async (kind) => ({
      filename: `${kind.replace(" ", "-")}.pdf`,
      content: await kitPdf(owner, kit, kind),
    })),
  );
  const digest = attachments.map((file) =>
    createHash("sha256").update(file.content).digest("hex"),
  );
  const snapshot = [
    owner,
    reviewKey(workspace, job),
    docs.questions.map((question) => [question.prompt, question.answer]),
    attachmentKinds(job),
    from,
    to,
    expires,
    docs.subject,
    docs.body,
    digest,
  ];
  const seal = createHmac("sha256", secret)
    .update(JSON.stringify(snapshot))
    .digest("hex");
  return {
    seal,
    attachments,
    from,
    to,
    expires,
    subject: docs.subject,
    body: docs.body,
  };
}

async function sender(access: string, account: string) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId || !gmailEnabled())
    throw new Problem("Gmail sending is disabled.");
  const oauth = new OAuth2Client(clientId);
  try {
    const info = await oauth.getTokenInfo(access);
    if (
      info.aud !== clientId ||
      info.email !== account ||
      !info.scopes.includes("https://www.googleapis.com/auth/gmail.send") ||
      info.expiry_date <= Date.now()
    )
      throw new Error();
    return account;
  } catch {
    throw new Problem(
      "Reconnect the Gmail account matching your verified sign-in email.",
      403,
    );
  }
}

type Envelope = Awaited<ReturnType<typeof envelope>>;
export async function compose(mail: Envelope) {
  const composer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
  });
  const result = await composer.sendMail({
    from: mail.from,
    to: mail.to,
    subject: mail.subject,
    text: mail.body,
    attachments: mail.attachments,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  if (!Buffer.isBuffer(result.message))
    throw new Problem("Email composition failed.");
  return result.message;
}

async function sendMessage(mail: Envelope, access: string) {
  const message = await compose(mail);
  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(18000),
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: message.toString("base64url") }),
    },
  );
  if ([400, 401, 403].includes(response.status))
    return { state: "failed" as const };
  if (!response.ok) throw new Error();
  const resultId = z
    .object({ id: z.string().min(1) })
    .parse(await response.json());
  return { state: "sent" as const, receipt: resultId.id };
}

export async function dispatch(
  owner: string,
  revision: number,
  workspace: Workspace,
  job: Job,
  mail: Envelope,
  approval: string,
  deliver: () => ReturnType<typeof sendMessage>,
) {
  if (
    mail.expires < Date.now() ||
    !/^[a-f0-9]{64}$/.test(approval) ||
    !timingSafeEqual(Buffer.from(mail.seal), Buffer.from(approval))
  )
    throw new Problem("Review expired or changed. Review again.", 409);
  if (pending(job) || hasApplied(job))
    throw new Problem("Resolve the existing application first.", 409);
  await reserve(owner, "Send", 1, 10, 500);
  job.submission = {
    state: "unknown",
    at: iso(),
    kit: job.kits[0].id,
    to: mail.to,
  };
  addEvent(
    job,
    "send",
    `Email attempt to ${mail.to}. Check Gmail before retrying.`,
  );
  const claimed = await save(owner, revision, workspace);
  try {
    const result = await deliver();
    Object.assign(job.submission, result);
    addEvent(
      job,
      "send",
      result.state === "sent"
        ? "Accepted by Gmail. Employer receipt unconfirmed."
        : "Email rejected by Gmail. Review before trying again.",
    );
    return await save(owner, claimed, workspace);
  } catch {
    throw new Problem(
      "Send outcome unknown. Check Gmail and refresh. No automatic retry.",
      409,
    );
  }
}

export async function gmail(
  owner: string,
  account: string,
  revision: number,
  workspace: Workspace,
  job: Job,
  access: string,
  approval?: { seal: string; expires: number },
) {
  const route = emailRoute(job);
  if (!route)
    throw new Problem(
      "No verified email application route. Use the official application form.",
    );
  const from = await sender(access, account);
  if (job.board && job.remoteId) {
    const current = await fetchPosting(job.board, job.remoteId);
    if (
      current.description !== job.description ||
      postingTerms(current) !== postingTerms(job) ||
      (current.deadline && current.deadline < iso().slice(0, 10))
    )
      throw new Problem(
        "Posting changed or closed. Recheck the employer listing.",
      );
  }
  const mail = await envelope(
    owner,
    revision,
    workspace,
    job,
    from,
    route.to,
    approval?.expires ?? Date.now() + 300000,
    process.env.JOB_AGENT_REVIEW_SECRET!,
  );
  if (!approval)
    return {
      seal: mail.seal,
      expires: mail.expires,
      to: mail.to,
      from,
      subject: mail.subject,
      body: mail.body,
      files: mail.attachments.map((file) => file.filename),
    };
  return dispatch(owner, revision, workspace, job, mail, approval.seal, () =>
    sendMessage(mail, access),
  );
}
