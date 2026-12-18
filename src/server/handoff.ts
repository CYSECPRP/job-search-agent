import {
  countAnswer,
  hasApplied,
  pending,
  preflight,
} from "../domain/application.ts";
import { sensitive } from "../domain/evaluation.ts";
import { formTarget, googleForm, type FormPacket } from "../domain/forms.ts";
import { Problem, type Job, type Workspace } from "../domain/workspace.ts";
import { sameRole } from "./discovery.ts";
import { kitPdf, unsupported } from "./kit.ts";
import { digest } from "./render.ts";

export async function formPacket(
  owner: string,
  workspace: Workspace,
  job: Job,
  version: string,
  attach: boolean,
): Promise<FormPacket> {
  const kit = job.kits[0];
  const target = formTarget(job);
  if (
    !target ||
    !kit ||
    kit.id !== version ||
    !job.verifiedAt ||
    !["Drafted", "Ready"].includes(job.stage)
  )
    throw new Problem(
      "Verify the form destination and review the latest draft first.",
    );
  const blockers = preflight(workspace, job, kit).filter(
    (reason) =>
      (attach || reason !== "Resolve the PDF verification issues.") &&
      !reason.startsWith("Review and finalize") &&
      !reason.startsWith("Complete required answers"),
  );
  if (blockers.length) throw new Problem(blockers.join(" "));
  if (
    workspace.jobs.some(
      (other) =>
        other.id !== job.id &&
        sameRole(other, job) &&
        (pending(other) || hasApplied(other)),
    )
  )
    throw new Problem(
      "This role already has a submission or unresolved delivery.",
    );
  const profile = workspace.profile;
  const links = profile.links.split(/[\s,;|]+/);
  const fields: Record<string, string> = {
    name: profile.name,
    firstName: profile.firstName ?? "",
    lastName: profile.lastName ?? "",
    portfolio: profile.portfolio ?? "",
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    linkedin:
      links.find((link) =>
        /^https:\/\/(?:www\.)?linkedin\.com\/in\//i.test(link),
      ) ?? "",
    github: links.find((link) => /^https:\/\/github\.com\//i.test(link)) ?? "",
  };
  const answers: NonNullable<FormPacket["answers"]> = [];
  for (const question of kit.docs.questions) {
    const label = question.prompt
      .trim()
      .toLowerCase()
      .replace(/[?: *]+$/, "");
    if (
      !question.answer ||
      sensitive(label) ||
      (question.limit && countAnswer(question) > question.limit) ||
      unsupported(question.answer, profile, job).length
    )
      continue;
    if (
      /^(?:why (?:this (?:company|role)|do you want to work here)|motivation|cover letter)$/.test(
        label,
      )
    )
      fields[label] = question.answer;
    else if (
      /^(?:why |describe |tell us about |what interests |what attracted |how would you |share an example )/.test(
        label,
      )
    )
      answers.push({ prompt: label, value: question.answer });
  }
  const packet: FormPacket = {
    answers,
    fields,
    version,
    target,
    expires: Date.now() + 300000,
  };
  if (attach && !googleForm(target)) {
    if (
      kit.audit.Resume.checks.some((item) => !item.pass) ||
      unsupported(kit.docs.Resume, profile, job).length
    )
      throw new Problem("Review and verify your resume before attachment.");
    const bytes = await kitPdf(owner, kit, "Resume");
    packet.pdf = { base64: bytes.toString("base64"), digest: digest(bytes) };
  }
  return packet;
}
