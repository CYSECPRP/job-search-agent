import { Problem, type Job, type Profile } from "./workspace.ts";

export function googleForm(value: string) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.origin === "https://docs.google.com" &&
    !url.username &&
    !url.password &&
    /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(url.pathname)
  );
}

export const destinationFor = (job: Job) =>
  job.formUrl || job.applyUrl || job.url;
export const shortForm = (url: string) => /^https:\/\/forms\.gle\//i.test(url);

export function confirmDestination(job: Job, resolved?: string) {
  const original = destinationFor(job);
  if (!original) throw new Problem("Add the employer destination first.");
  if (!shortForm(original)) {
    if (resolved)
      throw new Problem("Only a Google short link can be resolved here.");
    delete job.resolvedForm;
    return;
  }
  if (!resolved || !googleForm(resolved))
    throw new Problem("Verify the final Google Form URL first.");
  if (job.verifiedAt && job.resolvedForm?.target !== resolved)
    throw new Problem(
      "This form has already been verified. Recheck the original posting.",
    );
  job.resolvedForm = { original, target: resolved };
}

export function formTarget(job: Job) {
  const target = destinationFor(job);
  if (!target || !URL.canParse(target)) return;
  if (shortForm(target)) {
    const resolved = job.resolvedForm;
    if (
      job.verifiedAt &&
      resolved?.original === target &&
      googleForm(resolved.target)
    )
      return resolved.target;
    return;
  }
  if (googleForm(target)) return target;
  const url = new URL(target);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return;
  const host = url.hostname;
  const path = url.pathname;
  if (
    /^[a-z0-9-]+\.wd\d{1,3}\.myworkdayjobs\.com$/.test(host) &&
    /^\/(?:[a-z]{2}[-_][A-Z]{2}\/)?[\w-]+\/job\/[\w+~/-]+$/.test(path)
  )
    return target;
  if (
    host === "jobs.smartrecruiters.com" &&
    /^\/[\w-]+\/[\w-]+(?:\/apply)?\/?$/.test(path)
  )
    return target;
  if (
    host === "apply.workable.com" &&
    /^\/[\w-]+\/j\/[\w-]+(?:\/apply)?\/?$/.test(path)
  )
    return target;
  if (
    /^[a-z0-9-]+\.recruitee\.com$/.test(host) &&
    /^\/o\/[\w-]+(?:\/c\/new)?\/?$/.test(path)
  )
    return target;
  if (
    ["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(
      url.hostname,
    ) &&
    /^\/[\w-]+\/jobs\/\d+\/?$/.test(url.pathname)
  )
    return target;
  if (
    ["jobs.lever.co", "jobs.ashbyhq.com"].includes(url.hostname) &&
    /^\/[\w-]+\/[\w-]+(?:\/apply|\/application)?\/?$/.test(url.pathname)
  )
    return target;
}

export function contactFields(profile: Profile) {
  const links = profile.links.split(/[\s,;|]+/);
  return {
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
}

export type FormPacket = {
  answers?: { prompt: string; value: string }[];
  version: string;
  target: string;
  expires: number;
  fields: Record<string, string>;
  pdf?: { base64: string; digest: string };
};
